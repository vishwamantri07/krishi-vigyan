import sqlite3

connection = sqlite3.connect("data/mandi_history.db")

query = """
SELECT
    COUNT(*) AS total_records,
    SUM(
        CASE
            WHEN min_price > 0
             AND max_price > 0
             AND modal_price > 0
             AND min_price <= max_price
             AND modal_price BETWEEN min_price AND max_price
            THEN 1 ELSE 0
        END
    ) AS clean_records
FROM mandi_prices
"""

result = connection.execute(query).fetchone()

print("Total records:", result[0])
print("Clean records:", result[1])
print("Suspicious records:", result[0] - result[1])

connection.close()