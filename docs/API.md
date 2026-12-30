# MediRecall REST API Documentation

Base URL: `/api/v1` (Swagger UI served at `/api/docs`)

## Public Endpoints (No Authentication Required)

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/v1/health` | Service and MongoDB connectivity health check |
| `GET` | `/api/v1/alerts` | Paginated list of **approved and published** alert records (`search`, `batch`, `category`, `month`, `manufacturer`, `page`, `limit`) |
| `GET` | `/api/v1/alerts/:id` | Retrieve a single approved & published alert record by `recordId` |
| `GET` | `/api/v1/sources` | List official CDSCO source document provenance records |
| `GET` | `/api/v1/datasets/latest` | Retrieve the latest Ed25519-signed dataset manifest |
| `GET` | `/api/v1/datasets/:version/manifest` | Retrieve manifest for a specific dataset version |
| `GET` | `/api/v1/datasets/:version/download` | Download the published JSON dataset bundle (`X-Dataset-SHA256` header included) |

## Administrator Endpoints (Bearer JWT Required)

| Method | Path | Role | Description |
|---|---|---|---|
| `POST` | `/api/v1/admin/login` | Public (Rate-Limited) | Authenticate admin/reviewer with email + password |
| `POST` | `/api/v1/admin/logout` | Any Admin | Record logout in audit log |
| `GET` | `/api/v1/admin/stats` | Any Admin | Dashboard counts and monthly alert trends |
| `GET` | `/api/v1/admin/sources` | Any Admin | List imported source PDFs |
| `GET` | `/api/v1/admin/reviews` | Any Admin | Filter records by `PENDING_REVIEW`, `APPROVED`, `REJECTED`, `SUPERSEDED`, or `ALL` |
| `POST` | `/api/v1/admin/import` | `ADMIN` / `REVIEWER` | Import validated pipeline JSON records into `PENDING_REVIEW` |
| `PATCH` | `/api/v1/admin/alerts/:id` | `ADMIN` / `REVIEWER` | Edit fields, reject, or mark record superseded with audit trail |
| `POST` | `/api/v1/admin/alerts/:id/approve` | `ADMIN` / `REVIEWER` | Approve verified record for publication |
| `GET` | `/api/v1/admin/datasets` | Any Admin | List published dataset versions |
| `POST` | `/api/v1/admin/datasets/publish` | `ADMIN` | Package approved records, compute SHA-256, sign with Ed25519, and publish |
| `GET` | `/api/v1/admin/audit-logs` | Any Admin | Retrieve immutable admin audit log entries |
