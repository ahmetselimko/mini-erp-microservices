# Mini ERP — microservices with .NET 8, Angular, RabbitMQ and Kubernetes

A small manufacturing ERP that turns sales orders into a **material requirements plan (MRP)**.
It is built as event-driven microservices: placing an order publishes an event, and the planning
service consumes it and replans automatically.

![MRP screen](docs/screenshot-mrp.png)

## Architecture

```
                ┌────────────────────────┐
  Angular SPA ──►  API Gateway (YARP)    │  rate limiting, CORS, health-checked routing
                └──┬─────────┬─────────┬─┘
                   │         │         │
          ┌────────▼──┐ ┌────▼─────┐ ┌─▼──────────┐
          │ Inventory │ │  Orders  │ │  Planning  │
          │ items/BOM │ │  sales   │ │  MRP engine│
          └──┬─────┬──┘ └──┬────┬──┘ └──┬──────┬──┘
             │     │       │    │ OrderPlaced  │
          Redis  Postgres Postgres └─► RabbitMQ ─┘   Postgres
         (cache)  (inventory) (orders + outbox)       (planning)
```

| Service | Responsibility | Highlights |
|---|---|---|
| **Inventory.Api** | Items, stock, bills of materials | EF Core + PostgreSQL, optimistic concurrency (`xmin`), BOM cycle detection, Redis cache-aside for master data |
| **Orders.Api** | Sales orders | **Transactional outbox**: order and event saved in one transaction, background publisher sends to RabbitMQ; resilient HTTP client (retry, timeout, circuit breaker) |
| **Planning.Api** | MRP runs and planned orders | **Idempotent consumer** with dead-letter queue, replans on every order event |
| **Planning.Core** | Pure MRP algorithm | Low-level coding, weekly time buckets, netting with safety stock, lot sizing, lead-time offsetting, BOM explosion — fully unit-tested |
| **Gateway.Api** | Single entry point | YARP reverse proxy, per-IP rate limiting, active health checks |
| **frontend** | Angular 18 + TypeScript | Standalone components, signals, reactive forms, HTTP interceptor for ProblemDetails errors |

## Tech stack

C# 12 / .NET 8 · ASP.NET Core Web API · Entity Framework Core · PostgreSQL · Redis · RabbitMQ ·
YARP · Angular 18 · TypeScript · Docker / Docker Compose · Kubernetes (Kustomize, HPA, probes) ·
GitHub Actions (build, test, coverage, image publishing to GHCR, manifest validation) · xUnit

## Run it

### Everything with Docker Compose

```bash
docker compose up --build
```

| URL | What |
|---|---|
| http://localhost:4200 | Angular app |
| http://localhost:8080/api/items | API through the gateway |
| http://localhost:15672 | RabbitMQ management (guest / guest) |

Try it: open **Sales orders**, place an order for `BIKE-CITY`, then open **MRP**. The planning
service has already replanned; the wheel, frame, tube and spoke requirements come from exploding the bicycle's BOM.

### Kubernetes

```bash
kubectl apply -k deploy/k8s
```

Creates the `mini-erp` namespace with PostgreSQL (StatefulSet), Redis, RabbitMQ, the four .NET services
(readiness/liveness probes, resource limits), the web app, an Ingress (`mini-erp.local`) and a
HorizontalPodAutoscaler for Orders. Images are published to `ghcr.io/ahmetselimko/mini-erp-*` by CI.

### Local development

```bash
docker compose up postgres redis rabbitmq        # infrastructure only
dotnet run --project src/Services/Inventory/Inventory.Api   # :5101 (Swagger at /swagger)
dotnet run --project src/Services/Orders/Orders.Api         # :5102
dotnet run --project src/Services/Planning/Planning.Api     # :5103
dotnet run --project src/Gateway/Gateway.Api                # :8080
cd frontend && npm install && npx ng serve                   # :4200, proxies /api to :8080
```

### Tests

```bash
dotnet test
```

- `Planning.Core.Tests` — the MRP algorithm: netting, lot sizing, lead-time offset, multi-level BOM explosion,
  shared components (low-level codes), late releases, horizon limits, cycle detection.
- `Inventory.Api.Tests` — API tests with `WebApplicationFactory` (in-memory database and cache): CRUD,
  duplicate codes, negative stock, BOM cycles, master-data snapshot.

## API overview

| Method | Path | Description |
|---|---|---|
| GET/POST | `/api/items` | List (search) / create items |
| PUT/DELETE | `/api/items/{id}` | Update / delete |
| POST | `/api/items/{id}/stock-adjustments` | Receive or issue stock (logged as movements) |
| GET/POST/DELETE | `/api/items/{id}/bom` | Bill of materials |
| GET | `/api/master-data` | Items + BOM snapshot (cached in Redis) |
| GET/POST | `/api/orders` | Sales orders |
| POST | `/api/orders/{id}/cancel` | Cancel (publishes `OrderCancelled`) |
| GET | `/api/planned-orders` | Current plan (`?lateOnly=true`) |
| POST | `/api/mrp/run` | Run MRP now, returns full time-phased records |
| GET | `/api/mrp/runs` | Run history |

Errors follow RFC 7807 (ProblemDetails).

## Design notes

- **Database per service**: each service owns its schema; Planning keeps its own copy of demand built from events.
- **At-least-once delivery**: the outbox may publish an event twice (for example with two Orders replicas);
  Planning records processed message keys, so duplicates are ignored.
- **Failure handling**: messages that fail twice go to `planning.order-events.dlq`; a failed replan does not
  lose the demand change.
- The schema is created on startup with `EnsureCreated` to keep the demo simple; a production setup would use EF Core migrations.

## Project layout

```
src/
  BuildingBlocks/   MiniErp.Contracts (events, DTOs) · MiniErp.Messaging (RabbitMQ publisher/subscriber)
  Services/         Inventory.Api · Orders.Api · Planning.Api · Planning.Core
  Gateway/          Gateway.Api
tests/              Planning.Core.Tests · Inventory.Api.Tests
frontend/           Angular app + nginx config
deploy/             postgres init script · k8s manifests
.github/workflows/  CI pipeline
```
