import re
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from dependencies import get_current_user, get_db
from models import ContainerSortPreference, Inventory, User, UserSortPreference
from routes.inventory import can_access_inventory

router = APIRouter()


class SortCriterion(BaseModel):
    field: str
    direction: Literal["asc", "desc"]

    @field_validator("field")
    @classmethod
    def valid_field(cls, value: str) -> str:
        if not re.fullmatch(r"(?:name|date|quantity|metadata:[1-9][0-9]{0,9})", value):
            raise ValueError("Campo di ordinamento non valido")
        return value


class SortCriteria(BaseModel):
    criteria: list[SortCriterion] = Field(min_length=1, max_length=50)

    @model_validator(mode="after")
    def distinct_fields(self):
        if len({entry.field for entry in self.criteria}) != len(self.criteria):
            raise ValueError("I campi di ordinamento devono essere distinti")
        return self


class PriorityOrder(BaseModel):
    priority_order: Literal["asc", "desc"]


def accessible_container(db: Session, user: User, inventory_id: int) -> Inventory:
    inventory = db.get(Inventory, inventory_id)
    if inventory is None or not can_access_inventory(user, inventory, action="view"):
        raise HTTPException(status_code=404, detail="Contenitore non trovato")
    return inventory


@router.get("/containers/{inventory_id}")
def get_container_sort(inventory_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    accessible_container(db, user, inventory_id)
    row = db.get(ContainerSortPreference, (user.id, inventory_id))
    return {"criteria": row.criteria if row else [{"field": "name", "direction": "asc"}]}


@router.put("/containers/{inventory_id}")
def put_container_sort(inventory_id: int, payload: SortCriteria, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    inventory = accessible_container(db, user, inventory_id)
    if inventory.type == "CHECKLIST" and any(entry.field == "quantity" for entry in payload.criteria):
        raise HTTPException(status_code=422, detail="Quantità non è un ordinamento disponibile per le liste")
    db.execute(select(User.id).where(User.id == user.id).with_for_update())
    row = db.get(ContainerSortPreference, (user.id, inventory_id))
    criteria = [entry.model_dump() for entry in payload.criteria]
    if row is None:
        row = ContainerSortPreference(user_id=user.id, inventory_id=inventory_id, criteria=criteria)
        db.add(row)
    else:
        row.criteria = criteria
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        accessible_container(db, user, inventory_id)
        row = db.get(ContainerSortPreference, (user.id, inventory_id))
        if row is None:
            raise
        row.criteria = criteria
        db.commit()
    return {"criteria": criteria}


@router.get("/priority")
def get_priority(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    row = db.get(UserSortPreference, user.id)
    return {"priority_order": row.priority_order if row else "desc"}


@router.put("/priority")
def put_priority(payload: PriorityOrder, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    db.execute(select(User.id).where(User.id == user.id).with_for_update())
    row = db.get(UserSortPreference, user.id)
    if row is None:
        db.add(UserSortPreference(user_id=user.id, priority_order=payload.priority_order))
    else:
        row.priority_order = payload.priority_order
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        row = db.get(UserSortPreference, user.id)
        if row is None:
            raise
        row.priority_order = payload.priority_order
        db.commit()
    return payload
