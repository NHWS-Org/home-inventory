import os
from app_version import API_VERSION
from fastapi import FastAPI, Depends
from contextlib import asynccontextmanager
import logging
from logging_filters import HealthCheckAccessFilter
from database import SessionLocal
from dependencies import init_roles_and_admin, get_db, initialize_settings, get_current_user
from sqlalchemy.orm import Session
from routes.auth import router as auth_router
from routes.user import router as user_router
from routes.admin import router as admin_router
from routes.inventory import inventory_router, checklist_router, list_inventories_base
from routes.item import router as item_router
from routes.barcode import admin_router as barcode_admin_router, router as barcode_router
from routes.assignment import router as assignment_router
from routes.system import router as system_router
from routes.settings import router as settings_router
from routes.backup import router as backup_router
from routes.audit import router as audit_router
from routes.metadata import router as metadata_router
from routes.filters import router as filters_router
from routes.generic_filters import router as generic_filters_router
from routes.triggers import router as triggers_router
from routes.notifications import router as notifications_router
from routes.sort_preferences import router as sort_preferences_router
from fastapi.middleware.cors import CORSMiddleware
from models import Inventory, Item, User
from scheduler import start_scheduler
from fastapi.responses import JSONResponse
from push_config import load_push_config

logging.basicConfig(level=logging.INFO)
logging.getLogger("uvicorn.access").addFilter(
    HealthCheckAccessFilter(os.getenv("FASTAPI_ROOT_PATH", ""))
)

@asynccontextmanager
async def lifespan(app: FastAPI):
    load_push_config(create_if_missing=True)
    db = SessionLocal()
    try:
        init_roles_and_admin(db)
        initialize_settings(db)
        yield
    finally:
        db.close()

api_version = API_VERSION

app = FastAPI(
    lifespan=lifespan
   ,title="Home Inventory"
   ,version=api_version
   #,openapi_url="/api/openapi.json" # Per usare il reverse proxy
   #,docs_url="/api/docs"            # Per usare il reverse proxy
   #,redoc_url="/api/redoc"          # Per usare il reverse proxy
)
app.openapi_schema = None  # Rigenera lo schema alla prima richiesta

# Avvio dello scheduler per i backup
start_scheduler()

# Security: Avoid wildcard origins when allow_credentials=True to prevent credential leakage via CORS
_default_origins = "http://localhost:3000,http://127.0.0.1:3000,http://localhost,http://127.0.0.1"
_raw_cors_origins = os.getenv("CORS_ORIGINS", _default_origins).strip()
if _raw_cors_origins == "*":
    cors_origins = ["*"]
    cors_allow_credentials = False
else:
    cors_origins = [o.strip() for o in _raw_cors_origins.split(",") if o.strip()]
    cors_allow_credentials = True

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=cors_allow_credentials,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router, prefix="/auth", tags=["Auth"])
app.include_router(user_router, prefix="/user", tags=["User"])
app.include_router(admin_router, prefix="/admin", tags=["Admin"])
app.include_router(inventory_router, prefix="/inventory", tags=["Inventory"])
app.include_router(checklist_router, prefix="/checklist", tags=["Checklist"])
app.include_router(item_router, prefix="/item", tags=["Item"])
app.include_router(barcode_router, prefix="/barcode", tags=["Barcode"])
app.include_router(barcode_admin_router, prefix="/barcode/admin", tags=["Barcode Admin"])
app.include_router(assignment_router, prefix="/assignment", tags=["Assignment"])
app.include_router(system_router, prefix="/system", tags=["System"])
app.include_router(settings_router, prefix="/settings", tags=["Settings"])
app.include_router(backup_router, prefix="/backup", tags=["Backups"])
app.include_router(audit_router, prefix="/audit", tags=["Audit"])
app.include_router(metadata_router, prefix="/metadata", tags=["Metadata"])
app.include_router(filters_router, prefix="/filter-templates", tags=["Filter Templates"])
app.include_router(generic_filters_router, prefix="/filters", tags=["Filters"])
app.include_router(triggers_router, prefix="/triggers", tags=["Triggers"])
app.include_router(notifications_router, prefix="/notifications", tags=["Notifications"])
app.include_router(sort_preferences_router, prefix="/sort-preferences", tags=["Sort Preferences"])

@app.get("/")
def home():
    db = SessionLocal()
    num_inventories = db.query(Inventory).filter(Inventory.type == "INVENTORY").count()
    num_checklists = db.query(Inventory).filter(Inventory.type == "CHECKLIST").count()
    num_inventories_items = db.query(Item).filter(Item.inventory.has(type="INVENTORY")).count()
    num_checklists_items = db.query(Item).filter(Item.inventory.has(type="CHECKLIST")).count()
    num_users = db.query(User).count()
    db.close()

    return {
        "title": "Home Inventory/List Management",
        "message": "Benvenuto nell'applicazione di gestione inventari e liste!",
        "stats": {
            "total_inventories": num_inventories,
            "total_inventories_items": num_inventories_items,
            "total_checklists": num_checklists,
            "total_checklists_items": num_checklists_items,
            "total_users": num_users
        }
    }

@app.get("/recents")
def get_recent_items(
    limit: int = 5,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    inventories = list_inventories_base("INVENTORY", "", db, current_user)
    checklists = list_inventories_base("CHECKLIST", "", db, current_user)

    for i in inventories:
        i["type"] = "INVENTORY"
    for c in checklists:
        c["type"] = "CHECKLIST"

    combined = inventories + checklists
    combined.sort(key=lambda x: x["data_mod"], reverse=True)

    # Arricchisce i risultati recenti con username dell'ultimo modificatore.
    recent_slice = combined[:limit]
    user_mod_ids = {
        item.get("user_mod")
        for item in recent_slice
        if item.get("user_mod") is not None
    }
    username_by_id = {
        user.id: user.username
        for user in db.query(User).filter(User.id.in_(user_mod_ids)).all()
    } if user_mod_ids else {}

    for item in recent_slice:
        item["username_mod"] = username_by_id.get(item.get("user_mod"))

    return recent_slice  # Restituisce gli ultimi N elementi
