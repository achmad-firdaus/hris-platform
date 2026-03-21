# Production Docker Notes

- Production runtime uses `docker-compose.prod.yml`.
- Backend and frontend are built without source bind mounts.
- Database uses persistent volume `postgres_data_prod`.
