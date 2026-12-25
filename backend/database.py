from sqlalchemy import create_engine, inspect
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from config import DATABASE_URL


connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(DATABASE_URL, connect_args=connect_args)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def migrate_ticket_approval_schema(database_engine=engine) -> None:
    columns = {column["name"] for column in inspect(database_engine).get_columns("tickets")}
    additions = {
        "approval_status": "VARCHAR(20) NOT NULL DEFAULT 'Approved'",
        "approved_by": "INTEGER REFERENCES users(id)",
        "approved_at": "DATETIME",
        "rejection_reason": "TEXT",
    }
    with database_engine.begin() as connection:
        for name, definition in additions.items():
            if name not in columns:
                connection.exec_driver_sql(f"ALTER TABLE tickets ADD COLUMN {name} {definition}")
        connection.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS ix_tickets_approval_status ON tickets (approval_status)"
        )
