
import pandas as pd
from pathlib import Path

REQUIRED_COLUMNS = [
    "commodity",
    "market",
    "date",
    "modal_price",
    "arrival_quantity"
]


def load_and_validate_csv(file_path):
    """
    Load an agricultural CSV file and validate its structure.
    """

    try:
        df = pd.read_csv(file_path)

        # Normalize column names
        df.columns = (
            df.columns.str.strip()
            .str.lower()
            .str.replace(" ", "_")
        )

        # Check required columns
        missing_columns = [
            col for col in REQUIRED_COLUMNS
            if col not in df.columns
        ]

        if missing_columns:
            return {
                "success": False,
                "error": "Missing required columns",
                "missing_columns": missing_columns
            }

        # Keep required columns
        df = df[REQUIRED_COLUMNS].copy()

        # Clean text columns
        df["commodity"] = df["commodity"].astype("string").str.strip()
        df["market"] = df["market"].astype("string").str.strip()

        # Convert numeric and date columns
        df["date"] = pd.to_datetime(df["date"], errors="coerce")
        df["modal_price"] = pd.to_numeric(
            df["modal_price"], errors="coerce"
        )
        df["arrival_quantity"] = pd.to_numeric(
            df["arrival_quantity"], errors="coerce"
        )

        # Remove invalid rows
        df = df.dropna(subset=REQUIRED_COLUMNS)

        # Remove impossible values
        df = df[
            (df["modal_price"] > 0) &
            (df["arrival_quantity"] >= 0) &
            (df["commodity"] != "") &
            (df["market"] != "")
        ]

        # Remove duplicate records
        df = df.drop_duplicates(
            subset=["commodity", "market", "date"]
        )

        df = df.sort_values("date").reset_index(drop=True)

        return {
            "success": True,
            "rows": len(df),
            "columns": REQUIRED_COLUMNS,
            "data": df
        }

    except Exception as e:
        return {
            "success": False,
            "error": str(e)
        }
