-- The client's name typed at the till, printed on the receipt and its reprints (F-44, D-31). Optional,
-- for any payment method; NULL when none was typed and on every earlier bill. Never in events or AI facts.
ALTER TABLE "orders" ADD COLUMN "client_name" VARCHAR(120);

ALTER TABLE "orders" ADD CONSTRAINT "orders_client_name_ck" CHECK ("client_name" IS NULL OR char_length(btrim("client_name")) BETWEEN 1 AND 120);
