# ADR 0010: Simulated carriers run as their own service
Status: accepted (2026-12-13)

The eight fictional carriers are served by a `carriers` Compose service (same image, own FrankenPHP process) from the namespace `App\Simulator`. A slow or failing carrier then holds its own threads, not the API's, and the mesh talks to carriers over real HTTP with real timeouts. `App\Simulator` may use `Domain` value types and vendor code; nothing in the product layers may import it.
