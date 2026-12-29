CREATE SCHEMA sales;
CREATE TABLE sales.customer (
  tenant_id uuid NOT NULL,
  id bigint NOT NULL,
  name varchar(80) NOT NULL,
  state text DEFAULT 'active',
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, name),
  CHECK (length(name) > 0)
);
CREATE TABLE sales.orders (
  id bigint PRIMARY KEY,
  tenant_id uuid NOT NULL,
  customer_id bigint,
  total numeric(12,2) NOT NULL DEFAULT 0,
  CHECK (total >= 0)
);
ALTER TABLE sales.orders ADD CONSTRAINT order_customer
  FOREIGN KEY (tenant_id, customer_id) REFERENCES sales.customer(tenant_id, id) ON DELETE RESTRICT;
CREATE INDEX order_customer_lookup ON sales.orders (tenant_id, customer_id);
CREATE UNIQUE INDEX order_positive_total ON sales.orders (total) WHERE total > 0;
COMMENT ON TABLE sales.orders IS '订单声明结构；业务状态含义待代码确认';
COMMENT ON COLUMN sales.orders.total IS '订单金额（币种未提供）';
