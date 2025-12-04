# PARKGATAN Development Workflow

## Overview
The PARKGATAN IoT Platform supports two operational modes:
- **Production Mode**: Docker-based deployment accessible via web (parkgatan.ttiot.se)
- **Development Mode**: Local Node.js with auto-reload for rapid iteration

## Current Infrastructure

### Services
- **InfluxDB**: Time-series database (port 8086)
- **Grafana**: Visualization dashboard (port 3002)
- **Mosquitto**: MQTT broker (ports 1884, 9002)
- **PARKGATAN App**: Main application (port 3000)
- **PARKGATAN Web**: Nginx frontend (port 8090)
- **Cloudflare Tunnel**: Secure web exposure (configured for port 8090)

### Web Access
- **Production**: https://parkgatan.ttiot.se (via Cloudflare tunnel → Docker port 8090)
- **Development**: http://localhost:3000 (local only, no web access)
- **Grafana**: https://grafana-parkgatan.ttiot.se
- **InfluxDB**: https://influx-parkgatan.ttiot.se

## Quick Start Commands

### Switch to Production Mode
```bash
./start-prod.sh
```
This will:
1. Stop any development servers
2. Build TypeScript
3. Build Docker images
4. Start all containers
5. Enable web access via parkgatan.ttiot.se

### Switch to Development Mode
```bash
./start-dev.sh
```
This will:
1. Stop production app container
2. Ensure infrastructure services are running
3. Build TypeScript
4. Start development server with auto-reload
5. Local access only (port 3000)

## Development Workflow

### 1. Making Code Changes
```bash
# Start development mode
./start-dev.sh

# Edit files in src/
# Run build after changes
npm run build

# Server auto-restarts when dist/ changes
```

### 2. Environment Variables
Development environment variables are configured in `nodemon.json`:
- Shelly Cloud credentials
- InfluxDB connection
- Collection intervals
- Log levels

### 3. Testing Changes
- Access UI at http://localhost:8090 (served by Docker nginx)
- API available at http://localhost:3000
- Monitor logs in terminal

### 4. Committing Changes
```bash
# Build and test
npm run build

# Commit
git add .
git commit -m "Your message"
git push
```

## Production Deployment

### 1. Build and Deploy
```bash
# Switch to production
./start-prod.sh

# Verify services
docker compose ps

# Check logs if needed
docker compose logs -f parkgatan-app
```

### 2. Docker Management
```bash
# Rebuild after code changes
docker compose build parkgatan-app
docker compose restart parkgatan-app

# Full restart
docker compose down
docker compose up -d

# View logs
docker compose logs -f [service-name]
```

## Cloudflare Tunnel Configuration

The tunnel is configured in `cloudflare-config.yml`:
- Main site: parkgatan.ttiot.se → port 8090 (Docker nginx)
- API endpoint: api-parkgatan.ttiot.se → port 3000
- Grafana: grafana-parkgatan.ttiot.se → Grafana container
- InfluxDB: influx-parkgatan.ttiot.se → InfluxDB container

**Note**: The tunnel always points to Docker port 8090 for the main site, so development mode (port 3000) is not accessible via the web domain.

## File Structure

```
parkgatan.1.1.0/
├── src/                    # TypeScript source code
├── dist/                   # Compiled JavaScript (auto-generated)
├── config/                 # Configuration files
├── frontend/              # Web UI files
├── docker-compose.yml     # Main Docker configuration
├── docker-compose.tunnel.yml # Cloudflare tunnel extension
├── Dockerfile             # App container build
├── nodemon.json          # Development server config
├── start-dev.sh          # Development mode script
├── start-prod.sh         # Production mode script
└── cloudflare-config.yml # Tunnel routing configuration
```

## Common Tasks

### Check System Status
```bash
# Docker services
docker compose ps

# Development server
ps aux | grep node

# Check ports
netstat -tulpn | grep -E "3000|8086|8090"
```

### View Logs
```bash
# Production logs
docker compose logs -f parkgatan-app

# All services
docker compose logs -f

# Development logs (shown in terminal)
```

### Database Management
```bash
# Access InfluxDB CLI
docker exec -it parkgatan-influxdb influx

# Create bucket
influx bucket create -n bucket-name -o parkgatan -r 90d

# Query data
influx query 'from(bucket: "teknikrum") |> range(start: -1h)'
```

### Troubleshooting

#### Port Conflicts
```bash
# Find process using port
lsof -i :3000

# Kill process if needed
kill -9 [PID]
```

#### Docker Issues
```bash
# Clean rebuild
docker compose down
docker compose build --no-cache
docker compose up -d
```

#### Environment Variables
- Development: Check `nodemon.json`
- Production: Check `.env` file and Docker Compose environment sections

## Best Practices

1. **Development**: Use `./start-dev.sh` for rapid iteration
2. **Testing**: Always test in development before deploying
3. **Building**: Run `npm run build` before switching to production
4. **Commits**: Commit changes before switching modes
5. **Monitoring**: Keep Grafana open to monitor metrics
6. **Logs**: Check logs regularly for errors

## Mode Comparison

| Feature | Development | Production |
|---------|------------|------------|
| Auto-reload | ✅ Yes (nodemon) | ❌ No |
| Web access | ❌ Local only | ✅ parkgatan.ttiot.se |
| Build required | After each change | Once before deploy |
| Performance | Good | Best |
| Debugging | Easy | Via Docker logs |
| Port | 3000 | 8090 (nginx) |

## Next Steps

For seamless web access in both modes, consider:
1. Adding a development Cloudflare tunnel configuration
2. Implementing a reverse proxy that auto-detects which mode is running
3. Creating a unified entry point that routes to the appropriate service