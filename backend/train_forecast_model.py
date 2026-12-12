import joblib

from services.price_forecasting import (
    MODEL_PATH,
    prepare_training_data,
    train_common_model,
)


def main():
    prepared = prepare_training_data()
    feature_frame = prepared["feature_frame"]
    artifact = train_common_model(feature_frame)
    metadata = artifact["metadata"]
    metadata["raw_records"] = len(prepared["raw_records"])
    metadata["cleaned_records"] = len(prepared["cleaned_records"])
    metadata["daily_observations"] = len(prepared["daily_prices"])

    MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
    temporary_path = MODEL_PATH.with_suffix(".tmp")
    try:
        joblib.dump(artifact, temporary_path)
        temporary_path.replace(MODEL_PATH)
    finally:
        if temporary_path.exists():
            temporary_path.unlink()

    print(f"Model: {metadata['model']}")
    print(f"Saved to: {MODEL_PATH}")
    print(f"Source records: {metadata['raw_records']}")
    print(f"Cleaned source records: {metadata['cleaned_records']}")
    print(f"Daily observations: {metadata['daily_observations']}")
    print(f"Feature-ready observations: {metadata['feature_observations']}")
    print(f"Training observations: {metadata['training_observations']}")
    print(f"Chronological test observations: {metadata['test_observations']}")
    print(f"Test period: {metadata['test_start_date']} to {metadata['test_end_date']}")
    print(
        "Metrics: "
        f"MAE={metadata['evaluation']['mae']:.4f}, "
        f"RMSE={metadata['evaluation']['rmse']:.4f}, "
        f"R2={metadata['evaluation']['r2']:.4f}"
    )


if __name__ == "__main__":
    main()
