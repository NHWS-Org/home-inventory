import importlib

from alembic.migration import MigrationContext
from alembic.operations import Operations
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from backup_archive import create_backup_archive, read_backup_archive
from dependencies import get_current_user, get_db
from models import Base, Inventory, Role, SharedInventory, User
from routes import backup
from routes.sort_preferences import router


@pytest.fixture
def setup():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)

    @event.listens_for(engine, "connect")
    def enable_foreign_keys(connection, _):
        connection.execute("PRAGMA foreign_keys=ON")

    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, expire_on_commit=False)
    with factory.begin() as db:
        db.add_all([Role(id=1, name="moderator"), Role(id=2, name="viewer")])
        db.flush()
        db.add_all([
            User(id=1, username="owner", role_id=1),
            User(id=2, username="viewer", role_id=2),
            User(id=3, username="other", role_id=1),
        ])
        db.flush()
        db.add_all([
            Inventory(id=1, name="Inventory", type="INVENTORY", owner_id=1),
            Inventory(id=2, name="List", type="CHECKLIST", owner_id=1),
            Inventory(id=3, name="Private", type="INVENTORY", owner_id=3),
        ])
        db.flush()
        db.add(SharedInventory(user_id=2, inventory_id=1))
    app = FastAPI()
    app.include_router(router, prefix="/sort-preferences")
    current = [1]

    def database():
        with factory() as db:
            yield db

    def current_user(db: Session = Depends(get_db)):
        return db.get(User, current[0])

    app.dependency_overrides[get_db] = database
    app.dependency_overrides[get_current_user] = current_user
    with TestClient(app) as client:
        yield factory, client, current
    engine.dispose()


def test_personal_container_and_priority_preferences_and_access(setup):
    factory, client, current = setup
    default = {"criteria": [{"field": "name", "direction": "asc"}]}
    payload = {"criteria": [{"field": "metadata:7", "direction": "desc"}, {"field": "date", "direction": "asc"}]}
    assert client.get("/sort-preferences/containers/1").json() == default
    assert client.put("/sort-preferences/containers/1", json=payload).json() == payload
    assert client.get("/sort-preferences/containers/2").json() == default
    assert client.put("/sort-preferences/priority", json={"priority_order": "asc"}).status_code == 200
    current[0] = 2
    assert client.get("/sort-preferences/containers/1").json() == default
    assert client.get("/sort-preferences/priority").json() == {"priority_order": "desc"}
    assert client.put("/sort-preferences/containers/1", json=default).status_code == 200
    assert client.get("/sort-preferences/containers/2").status_code == 404
    assert client.put("/sort-preferences/containers/3", json=payload).status_code == 404
    current[0] = 1
    assert client.get("/sort-preferences/containers/1").json() == payload
    assert client.get("/sort-preferences/priority").json() == {"priority_order": "asc"}
    current[0] = 2
    with factory.begin() as db:
        db.delete(db.query(SharedInventory).filter_by(user_id=2, inventory_id=1).one())
    assert client.get("/sort-preferences/containers/1").status_code == 404


@pytest.mark.parametrize("criteria", [
    [], [{"field": "name", "direction": "asc"}, {"field": "name", "direction": "desc"}],
    [{"field": "metadata:0", "direction": "asc"}], [{"field": "date", "direction": "wrong"}],
    [{"field": "name", "direction": "asc"}] * 51,
])
def test_invalid_criteria_are_rejected(setup, criteria):
    _, client, _ = setup
    assert client.put("/sort-preferences/containers/1", json={"criteria": criteria}).status_code == 422


def test_checklist_cannot_sort_by_quantity(setup):
    _, client, _ = setup
    response = client.put("/sort-preferences/containers/2", json={"criteria": [{"field": "quantity", "direction": "asc"}]})
    assert response.status_code == 422
    assert client.put("/sort-preferences/priority", json={"priority_order": "invalid"}).status_code == 422


def test_backup_restore_preserves_preferences(setup, tmp_path):
    factory, client, _ = setup
    payload = {"criteria": [{"field": "date", "direction": "desc"}]}
    assert client.put("/sort-preferences/containers/1", json=payload).status_code == 200
    assert client.put("/sort-preferences/priority", json={"priority_order": "asc"}).status_code == 200
    path = tmp_path / "sort.hibackup"
    with factory() as db:
        create_backup_archive(db, path, {
            "format": backup.BACKUP_FORMAT, "format_version": backup.BACKUP_FORMAT_VERSION,
            "db_alembic_version": "d3e4f5a6b7c8",
        })
    metadata, rows = read_backup_archive(path)
    assert client.put("/sort-preferences/containers/1", json={"criteria": [{"field": "name", "direction": "asc"}]}).status_code == 200
    with factory.begin() as db:
        backup._restore_backup_rows(db, rows, backup.RestoreRequest(confirm=True), metadata)
    assert client.get("/sort-preferences/containers/1").json() == payload
    assert client.get("/sort-preferences/priority").json() == {"priority_order": "asc"}


@pytest.mark.parametrize("existing", [(), ("user_sort_preferences",), ("container_sort_preferences",), ("user_sort_preferences", "container_sort_preferences")])
def test_migration_upgrade_and_downgrade(setup, existing):
    factory, _, _ = setup
    migration = importlib.import_module("migrations.versions.d3e4f5a6b7c8_personal_sort_preferences")
    with factory().get_bind().begin() as connection:
        for name in ("container_sort_preferences", "user_sort_preferences"):
            table = Base.metadata.tables[name]
            if name not in existing:
                table.drop(connection)
            elif name == "user_sort_preferences":
                connection.execute(table.insert().values(user_id=1, priority_order="asc"))
            else:
                connection.execute(table.insert().values(user_id=1, inventory_id=1, criteria=[{"field": "date", "direction": "desc"}]))
        with Operations.context(MigrationContext.configure(connection)):
            migration.upgrade()
            if "user_sort_preferences" in existing:
                assert connection.execute(Base.metadata.tables["user_sort_preferences"].select()).one().priority_order == "asc"
            if "container_sort_preferences" in existing:
                assert connection.execute(Base.metadata.tables["container_sort_preferences"].select()).one().criteria == [{"field": "date", "direction": "desc"}]
            migration.downgrade()


def test_migration_rejects_incompatible_existing_table(setup):
    factory, _, _ = setup
    migration = importlib.import_module("migrations.versions.d3e4f5a6b7c8_personal_sort_preferences")
    with factory().get_bind().begin() as connection:
        Base.metadata.tables["user_sort_preferences"].drop(connection)
        connection.exec_driver_sql("CREATE TABLE user_sort_preferences (user_id INTEGER PRIMARY KEY)")
        with Operations.context(MigrationContext.configure(connection)):
            with pytest.raises(RuntimeError, match="user_sort_preferences columns"):
                migration.upgrade()
