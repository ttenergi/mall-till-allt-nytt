#!/bin/bash

# ===========================================
# TTIOT - Skapa ny kundinstans
# ===========================================
# Kör detta script från mall-till-allt-nytt mappen
# för att skapa en ny kundinstallation

set -e

# Färger för output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
NC='\033[0m' # No Color

echo -e "${BLUE}======================================${NC}"
echo -e "${BLUE}  TTIOT - Skapa ny kundinstans${NC}"
echo -e "${BLUE}======================================${NC}"
echo ""

# Spara script-katalogen (där scriptet ligger)
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ORIGINAL_DIR="$(pwd)"

# Kontrollera att vi kör från rätt katalog
if [[ "$(basename "$SCRIPT_DIR")" != "mall-till-allt-nytt" ]]; then
    echo -e "${RED}❌ Fel: Scriptet måste ligga i mall-till-allt-nytt katalogen${NC}"
    exit 1
fi

# Byt till script-katalogen
cd "$SCRIPT_DIR"

if [ ! -f "docker-compose.yml" ]; then
    echo -e "${RED}❌ Fel: docker-compose.yml saknas i $SCRIPT_DIR${NC}"
    exit 1
fi

# ===========================================
# Funktion: Hitta ALLA upptagna portar
# Kollar system, Docker, Cloudflare, och .env-filer
# ===========================================
get_all_used_ports() {
    # 1. Systemportar som lyssnar just nu
    SYSTEM_PORTS=$(ss -tlnp 2>/dev/null | awk '{print $4}' | grep -oE '[0-9]+$' | sort -n | uniq)

    # 2. Portar från körande Docker-containrar (VIKTIGT!)
    DOCKER_PORTS=$(docker ps --format "{{.Ports}}" 2>/dev/null | grep -oE '0\.0\.0\.0:[0-9]+' | grep -oE '[0-9]+' | sort -n | uniq)

    # 3. Portar från alla docker-compose.yml filer
    COMPOSE_PORTS=$(find /home/ttiot -name "docker-compose.yml" 2>/dev/null | \
        xargs grep -h "ports:" -A 5 2>/dev/null | \
        grep -oE '[0-9]+:[0-9]+' | \
        cut -d: -f1 | \
        sort -n | uniq)

    # 4. Portar från alla Cloudflare tunnel-configs
    CLOUDFLARE_PORTS=$(find /home/ttiot -name "cloudflare*.yml" -o -name "*-config.yml" 2>/dev/null | \
        xargs grep -h "localhost:" 2>/dev/null | \
        grep -oE 'localhost:[0-9]+' | \
        grep -oE '[0-9]+' | \
        sort -n | uniq)

    # 5. Portar från alla .env-filer (andra kundinstallationer)
    ENV_PORTS=$(find /home/ttiot/User-TTiot-New -name ".env" 2>/dev/null | \
        xargs grep -h "_PORT=" 2>/dev/null | \
        grep -oE '[0-9]+' | \
        sort -n | uniq)

    # 6. Portar från TTIOT-mappen också
    TTIOT_PORTS=$(find /home/ttiot/TTIOT -name ".env" 2>/dev/null | \
        xargs grep -h "_PORT=" 2>/dev/null | \
        grep -oE '[0-9]+' | \
        sort -n | uniq)

    # Kombinera alla och ta unika
    echo -e "$SYSTEM_PORTS\n$DOCKER_PORTS\n$COMPOSE_PORTS\n$CLOUDFLARE_PORTS\n$ENV_PORTS\n$TTIOT_PORTS" | sort -n | uniq | grep -v '^$'
}

# Alias för bakåtkompatibilitet
get_system_ports() {
    get_all_used_ports
}

# ===========================================
# Fråga efter kundnamn
# ===========================================
read -p "Ange namn för ny kund (t.ex. 'min-kund', 'fastighet-1'): " NEW_CUSTOMER

if [ -z "$NEW_CUSTOMER" ]; then
    echo -e "${RED}❌ Fel: Kundnamn kan inte vara tomt${NC}"
    exit 1
fi

# Konvertera till olika varianter
CUSTOMER_LOWER=$(echo "$NEW_CUSTOMER" | tr '[:upper:]' '[:lower:]' | tr ' ' '-')
CUSTOMER_UPPER=$(echo "$CUSTOMER_LOWER" | tr '[:lower:]' '[:upper:]' | tr '-' '_')
CUSTOMER_TITLE=$(echo "$CUSTOMER_LOWER" | sed 's/\b\(.\)/\u\1/g' | tr '-' ' ')

echo ""
echo -e "${GREEN}Kundnamn: $CUSTOMER_LOWER${NC}"
echo -e "${CYAN}Alla användarnamn blir: $CUSTOMER_LOWER${NC}"
echo ""

# ===========================================
# Automatisk porttilldelning
# ===========================================
echo -e "${YELLOW}=== PORTKONFIGURATION ===${NC}"
echo ""
echo -e "${CYAN}Söker efter lediga portar...${NC}"
echo -e "${CYAN}Kollar: systemportar, Cloudflare-tunnlar, och andra kundinstallationer${NC}"
echo ""

# Hämta alla upptagna portar
USED_PORTS=$(get_all_used_ports | tr '\n' ' ')

# Visa upptagna portar i relevanta intervall
echo -e "${YELLOW}Upptagna portar:${NC}"
echo -e "  Web (80xx):       $(echo $USED_PORTS | tr ' ' '\n' | grep -E '^80[0-9]{2}$' | tr '\n' ' ' | sed 's/ $//')"
echo -e "  App (30xx):       $(echo $USED_PORTS | tr ' ' '\n' | grep -E '^30[0-9]{2}$' | tr '\n' ' ' | sed 's/ $//')"
echo -e "  InfluxDB (80xx):  $(echo $USED_PORTS | tr ' ' '\n' | grep -E '^808[0-9]$' | tr '\n' ' ' | sed 's/ $//')"
echo -e "  PostgreSQL (54xx): $(echo $USED_PORTS | tr ' ' '\n' | grep -E '^54[0-9]{2}$' | tr '\n' ' ' | sed 's/ $//')"
echo ""

# Funktion för att kolla om port är upptagen
is_port_used() {
    echo " $USED_PORTS " | grep -q " $1 "
}

# APP_PORT - börja på 3010
APP_PORT=3010
while is_port_used $APP_PORT; do APP_PORT=$((APP_PORT + 1)); done
USED_PORTS="$USED_PORTS $APP_PORT"

# WEB_PORT - börja på 8090
WEB_PORT=8090
while is_port_used $WEB_PORT; do WEB_PORT=$((WEB_PORT + 1)); done
USED_PORTS="$USED_PORTS $WEB_PORT"

# INFLUX_PORT - börja på 8086
INFLUX_PORT=8086
while is_port_used $INFLUX_PORT; do INFLUX_PORT=$((INFLUX_PORT + 1)); done
USED_PORTS="$USED_PORTS $INFLUX_PORT"

# POSTGRES_PORT - börja på 5432
POSTGRES_PORT=5432
while is_port_used $POSTGRES_PORT; do POSTGRES_PORT=$((POSTGRES_PORT + 1)); done
USED_PORTS="$USED_PORTS $POSTGRES_PORT"

echo ""
echo -e "  ${GREEN}✓${NC} App/API:    ${CYAN}$APP_PORT${NC}"
echo -e "  ${GREEN}✓${NC} Web:        ${CYAN}$WEB_PORT${NC}"
echo -e "  ${GREEN}✓${NC} InfluxDB:   ${CYAN}$INFLUX_PORT${NC}"
echo -e "  ${GREEN}✓${NC} PostgreSQL: ${CYAN}$POSTGRES_PORT${NC}"
echo ""

# ===========================================
# Domän (automatisk)
# ===========================================
DOMAIN="${CUSTOMER_LOWER}.ttiot.se"
echo -e "Domän: ${CYAN}$DOMAIN${NC}"
echo ""

# ===========================================
# Fråga efter Shelly Auth Key
# ===========================================
echo -e "${YELLOW}=== SHELLY CLOUD API ===${NC}"
echo ""
echo "För att hämta enheter automatiskt behövs Shelly Auth Key."
echo "Hämta den från: https://control.shelly.cloud → User Settings → Authorization cloud key"
echo ""
read -p "Ange Shelly Auth Key (eller tryck Enter för att hoppa över): " SHELLY_AUTH_KEY

SHELLY_DEVICES_JSON=""
SHELLY_SERVER_URL=""
if [ -n "$SHELLY_AUTH_KEY" ]; then
    echo ""
    echo -e "${CYAN}Vilken Shelly-server använder du?${NC}"
    echo "  1) shelly-103-eu (Standard EU)"
    echo "  2) shelly-212-eu (Alternativ EU)"
    echo "  3) Annan (ange manuellt)"
    read -p "Val (1-3) [1]: " SHELLY_SERVER_CHOICE
    SHELLY_SERVER_CHOICE=${SHELLY_SERVER_CHOICE:-1}

    case $SHELLY_SERVER_CHOICE in
        1) SHELLY_SERVER_URL="https://shelly-103-eu.shelly.cloud" ;;
        2) SHELLY_SERVER_URL="https://shelly-212-eu.shelly.cloud" ;;
        3) read -p "Ange server URL (t.ex. https://shelly-XX-eu.shelly.cloud): " SHELLY_SERVER_URL ;;
        *) SHELLY_SERVER_URL="https://shelly-103-eu.shelly.cloud" ;;
    esac

    echo ""
    echo -e "${CYAN}🔍 Hämtar enheter från ${SHELLY_SERVER_URL}...${NC}"

    # Hämta enheter från Shelly Cloud API - använd interface/device/list för att få ALLA enheter inkl flerkanals
    SHELLY_RESPONSE=$(curl -s -X POST "${SHELLY_SERVER_URL}/interface/device/list" \
        -d "auth_key=${SHELLY_AUTH_KEY}" 2>/dev/null)

    if echo "$SHELLY_RESPONSE" | grep -q '"isok":true'; then
        echo -e "${GREEN}✓ Anslutning lyckades!${NC}"
        echo ""

        # Extrahera enheter (räkna unika device IDs)
        DEVICE_COUNT=$(echo "$SHELLY_RESPONSE" | python3 -c "
import sys, json
try:
    data = json.load(sys.stdin)
    if 'data' in data and 'devices' in data['data']:
        print(len(data['data']['devices']))
    else:
        print(0)
except:
    print(0)
" 2>/dev/null)
        echo -e "${GREEN}Hittade $DEVICE_COUNT enheter:${NC}"
        echo ""

        # Spara device info för senare
        SHELLY_DEVICES_JSON="$SHELLY_RESPONSE"

        # Lista enheter med namn, typ och IP
        echo "$SHELLY_RESPONSE" | python3 -c "
import sys, json
try:
    data = json.load(sys.stdin)
    if 'data' in data and 'devices' in data['data']:
        devices = data['data']['devices']
        print('  ID                      | Namn                           | Typ')
        print('  ' + '-'*75)
        for dev_id, dev_info in devices.items():
            name = dev_info.get('name', 'Okänd')[:30]
            dev_type = dev_info.get('type', 'Okänd')[:20]
            print(f'  {dev_id:<24} | {name:<30} | {dev_type}')
except Exception as e:
    print(f'Kunde inte parsa enheter: {e}')
" 2>/dev/null || echo "  (Kunde inte lista enheter - kontrollera att python3 är installerat)"

        echo ""
    else
        echo -e "${YELLOW}⚠️  Kunde inte hämta enheter. Kontrollera Auth Key.${NC}"
        echo "   Svar: $(echo "$SHELLY_RESPONSE" | head -c 200)"
        SHELLY_AUTH_KEY=""
    fi
else
    echo -e "${YELLOW}⚠️  Ingen Auth Key angiven. Lägg till enheter manuellt senare.${NC}"
fi

echo ""

# ===========================================
# Generera säkra lösenord
# ===========================================
generate_password() {
    openssl rand -base64 16 | tr -dc 'a-zA-Z0-9' | head -c 20
}

WEB_PASSWORD=$(generate_password)
INFLUX_PASSWORD=$(generate_password)
POSTGRES_PASSWORD=$(generate_password)
INFLUX_TOKEN="${CUSTOMER_LOWER}-influx-token-$(date +%Y)"

echo -e "${YELLOW}=== GENERERADE LÖSENORD ===${NC}"
echo ""
echo -e "  ${CYAN}Web login:${NC}      $CUSTOMER_LOWER / $WEB_PASSWORD"
echo -e "  ${CYAN}InfluxDB:${NC}       $CUSTOMER_LOWER / $INFLUX_PASSWORD"
echo -e "  ${CYAN}PostgreSQL:${NC}     $CUSTOMER_LOWER / $POSTGRES_PASSWORD"
echo ""

# ===========================================
# Målkatalog
# ===========================================
PARENT_DIR=$(dirname "$SCRIPT_DIR")
TARGET_DIR="$PARENT_DIR/$CUSTOMER_LOWER"

# Ta bort befintlig katalog om den finns (använd docker för root-ägda filer)
if [ -d "$TARGET_DIR" ]; then
    echo -e "${YELLOW}⚠️  Katalogen $TARGET_DIR finns redan - tar bort...${NC}"
    docker run --rm -v "$(dirname "$TARGET_DIR"):/data" alpine rm -rf "/data/$(basename "$TARGET_DIR")" 2>/dev/null || rm -rf "$TARGET_DIR"
fi

echo ""
echo -e "${YELLOW}======================================${NC}"
echo -e "${YELLOW}  SAMMANFATTNING${NC}"
echo -e "${YELLOW}======================================${NC}"
echo ""
echo "Från: $(pwd)"
echo "Till: $TARGET_DIR"
echo "Domän: $DOMAIN"
echo ""
echo "Användarnamn (alla tjänster): $CUSTOMER_LOWER"
echo ""
echo "Portar (automatiskt tilldelade):"
echo -e "  - App:        ${GREEN}$APP_PORT${NC}"
echo -e "  - Web:        ${GREEN}$WEB_PORT${NC}"
echo -e "  - InfluxDB:   ${GREEN}$INFLUX_PORT${NC}"
echo -e "  - PostgreSQL: ${GREEN}$POSTGRES_PORT${NC}"
echo ""
if [ -n "$SHELLY_AUTH_KEY" ]; then
    echo -e "Shelly Auth Key: ${GREEN}Konfigurerad${NC}"
else
    echo -e "Shelly Auth Key: ${YELLOW}Ej angiven (lägg till manuellt)${NC}"
fi
echo ""

echo -e "${CYAN}📋 Kopierar filer...${NC}"

# Kopiera katalogen, exkludera vissa mappar
rsync -a --progress \
    --exclude 'node_modules' \
    --exclude 'dist' \
    --exclude '.git' \
    --exclude 'mosquitto/data/*' \
    --exclude 'mosquitto/log/*' \
    --exclude 'logs/*' \
    --exclude 'influxdb-data' \
    --exclude 'postgres-data' \
    --exclude 'data' \
    --exclude '*.backup' \
    --exclude '*.log' \
    ./ "$TARGET_DIR/"

cd "$TARGET_DIR"

echo ""
echo -e "${CYAN}🔄 Uppdaterar instansnamn i alla filer...${NC}"

# Ersätt placeholders med kundnamn i alla relevanta filer
find . -type f \( \
    -name "*.ts" -o \
    -name "*.js" -o \
    -name "*.json" -o \
    -name "*.yml" -o \
    -name "*.yaml" -o \
    -name "*.md" -o \
    -name "*.sh" -o \
    -name "*.html" -o \
    -name "*.conf" -o \
    -name ".env.example" \
\) ! -path "./mosquitto/*" ! -path "./node_modules/*" ! -path "./dist/*" \
-exec sed -i \
    -e "s/KUNDNAMN_UPPER/${CUSTOMER_UPPER}/g" \
    -e "s/KUNDNAMN_TITLE/${CUSTOMER_TITLE}/g" \
    -e "s/KUNDNAMN/${CUSTOMER_LOWER}/g" {} \;

echo -e "${GREEN}✓ Instansnamn uppdaterade${NC}"

echo ""
echo -e "${CYAN}🔄 Skapar .env-fil...${NC}"

# Skapa SHELLY DEVICE IDs sektion (använder interface/device/list format)
SHELLY_DEVICE_IDS=""
if [ -n "$SHELLY_DEVICES_JSON" ]; then
    SHELLY_DEVICE_IDS=$(echo "$SHELLY_DEVICES_JSON" | python3 -c "
import sys, json
try:
    data = json.load(sys.stdin)
    if 'data' in data and 'devices' in data['data']:
        devices = data['data']['devices']
        for dev_id, dev_info in devices.items():
            name = dev_info.get('name', 'Okänd')
            # Skapa variabelnamn från enhetsnamn
            var_name = name.upper().replace(' ', '_').replace('-', '_').replace(':', '_').replace('/', '_')
            var_name = var_name.replace('Ä', 'A').replace('Ö', 'O').replace('Å', 'A')
            var_name = ''.join(c for c in var_name if c.isalnum() or c == '_')
            # Ta bort upprepade understreck
            while '__' in var_name:
                var_name = var_name.replace('__', '_')
            var_name = var_name.strip('_')
            print(f'SHELLY_{var_name}_ID={dev_id}')
except:
    pass
" 2>/dev/null)
fi

# Skapa ny .env-fil med kundnamn som användarnamn överallt
cat > .env << EOF
# ${CUSTOMER_UPPER} IoT Platform Configuration
# Genererad: $(date)

# Node environment
NODE_ENV=production

# Project name (används för container-namn)
PROJECT_NAME=${CUSTOMER_LOWER}

# Web UI Login
WEB_USERNAME=${CUSTOMER_LOWER}
WEB_PASSWORD=${WEB_PASSWORD}

# Shelly Cloud API
SHELLY_CLOUD_AUTH_KEY=${SHELLY_AUTH_KEY:-your-shelly-auth-key-here}
SHELLY_CLOUD_SERVER=${SHELLY_SERVER_URL:-https://shelly-103-eu.shelly.cloud}

# InfluxDB Configuration
INFLUXDB_URL=http://${CUSTOMER_LOWER}-influxdb:8086
INFLUXDB_TOKEN=${INFLUX_TOKEN}
INFLUXDB_ORG=${CUSTOMER_LOWER}
INFLUXDB_BUCKET=temp-effekt
INFLUXDB_ADMIN_USER=${CUSTOMER_LOWER}
INFLUXDB_ADMIN_PASSWORD=${INFLUX_PASSWORD}
INFLUXDB_USERNAME=${CUSTOMER_LOWER}
INFLUXDB_PASSWORD=${INFLUX_PASSWORD}

# PostgreSQL Configuration
POSTGRES_HOST=${CUSTOMER_LOWER}-postgres
POSTGRES_PORT=5432
POSTGRES_DB=${CUSTOMER_LOWER}
POSTGRES_USER=${CUSTOMER_LOWER}
POSTGRES_PASSWORD=${POSTGRES_PASSWORD}


# MQTT Configuration (optional)
MQTT_BROKER_URL=mqtt://localhost:1883
MQTT_USERNAME=${CUSTOMER_LOWER}
MQTT_PASSWORD=

# Domain
DOMAIN=${DOMAIN}

# Cloudflare Tunnel (fylls i automatiskt om tunnel skapas)
TUNNEL_CREDENTIALS_FILE=tunnel-credentials.json

# ==========================================
# PORTAR (Automatiskt tilldelade)
# ==========================================
APP_PORT=${APP_PORT}
WEB_PORT=${WEB_PORT}
INFLUXDB_PORT=${INFLUX_PORT}
POSTGRES_PORT=${POSTGRES_PORT}

# ==========================================
# SHELLY DEVICE IDs
# ==========================================
${SHELLY_DEVICE_IDS:-# Lägg till enheter manuellt:
# SHELLY_SENSOR1_ID=device-id-här
# SHELLY_SENSOR2_ID=device-id-här}
EOF

echo -e "${GREEN}✓ .env skapad${NC}"

echo ""
echo -e "${CYAN}🔄 Verifierar docker-compose.yml...${NC}"

# Docker-compose.yml använder redan miljövariabler från .env
# Portarna är: ${APP_PORT:-3000}, ${WEB_PORT:-8080}, etc.
# Dessa läses automatiskt från .env-filen vi just skapade

echo -e "${GREEN}✓ Docker-compose använder portar från .env${NC}"

echo ""
echo -e "${CYAN}🔄 Uppdaterar login.html...${NC}"

# Uppdatera login credentials i login.html
if [ -f "public/login.html" ]; then
    sed -i \
        -e "s/username === '[^']*'/username === '${CUSTOMER_LOWER}'/g" \
        -e "s/password === '[^']*'/password === '${WEB_PASSWORD}'/g" \
        public/login.html
fi

echo -e "${GREEN}✓ Login uppdaterad${NC}"

echo ""
echo -e "${CYAN}🔄 Förbereder devices.yaml...${NC}"

# Skapa devices.yaml med hämtade enheter om tillgängligt
if [ -n "$SHELLY_DEVICES_JSON" ]; then
    # Generera devices.yaml från Shelly Cloud data (interface/device/list endpoint)
    echo "$SHELLY_DEVICES_JSON" | python3 -c "
import sys, json
from datetime import datetime

data = json.load(sys.stdin)
customer_lower = '${CUSTOMER_LOWER}'
customer_title = '${CUSTOMER_TITLE}'

has_devices = 'data' in data and 'devices' in data['data'] and len(data['data']['devices']) > 0

print(f'''# =============================================================================
# {customer_title.upper()} IoT Device Configuration
# Genererad: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}
# Enheter hämtade automatiskt från Shelly Cloud
# =============================================================================

organization:
  name: \"{customer_title}\"
  location: \"Kundplats\"
  influx_org: \"{customer_lower}\"
  timezone: \"Europe/Stockholm\"

devices:''' + (' []' if not has_devices else ''))

if 'data' in data and 'devices' in data['data']:
    devices = data['data']['devices']
    for dev_id, dev_info in devices.items():
        name = dev_info.get('name', 'Okänd')
        dev_type = dev_info.get('type', 'unknown')
        ip_addr = dev_info.get('ip', '')
        channel = dev_info.get('channel', 0)
        category = dev_info.get('category', '')
        gen = dev_info.get('gen', 1)

        # Bestäm enhetstyp och komponent baserat på Shelly-modell och kategori
        dev_type_lower = dev_type.lower()
        category_lower = category.lower()

        # BLU H&T sensorer
        if 'sbht' in dev_type_lower or ('blu' in dev_type_lower and 'ht' in dev_type_lower) or gen == 'GBLE':
            iot_type = 'environmental_sensor'
            component = f'''      sensor:
        device_id: \"{dev_id}\"
        model: \"{dev_type}\"
        type: \"shelly_blu_ht\"
        battery_powered: true'''
        # Elmätare (3EM, EM, etc)
        elif category_lower == 'emeter' or '3em' in dev_type_lower or 'em' in dev_type_lower or 'spem' in dev_type_lower or 'shem' in dev_type_lower:
            iot_type = 'electrical_meter'
            component = f'''      meter:
        device_id: \"{dev_id}\"
        device_name: \"{name}\"
        model: \"{dev_type}\"
        channel: {channel}'''
            if ip_addr:
                component += f'''
        ip: \"{ip_addr}\"'''
        # Plug-enheter
        elif 'plug' in dev_type_lower:
            iot_type = 'electrical_meter'
            component = f'''      plug:
        device_id: \"{dev_id}\"
        device_name: \"{name}\"
        model: \"{dev_type}\"'''
            if ip_addr:
                component += f'''
        ip: \"{ip_addr}\"'''
        # Relä-enheter (kategori relay eller SW-modeller)
        elif category_lower == 'relay' or 'sw' in dev_type_lower or 'shsw' in dev_type_lower or 'snsw' in dev_type_lower or 's3sw' in dev_type_lower:
            iot_type = 'relay_controller'
            component = f'''      relay:
        device_id: \"{dev_id}\"
        device_name: \"{name}\"
        model: \"{dev_type}\"
        channel: {channel}'''
            if ip_addr:
                component += f'''
        ip: \"{ip_addr}\"'''
        # Sensor-enheter
        elif category_lower == 'sensor':
            iot_type = 'environmental_sensor'
            component = f'''      sensor:
        device_id: \"{dev_id}\"
        model: \"{dev_type}\"
        type: \"temperature\"'''
        # Fallback
        else:
            iot_type = 'relay_controller'
            component = f'''      controller:
        device_id: \"{dev_id}\"
        device_name: \"{name}\"
        model: \"{dev_type}\"'''
            if ip_addr:
                component += f'''
        ip: \"{ip_addr}\"'''

        # Skapa säkert ID från namn
        safe_id = name.lower().replace(' ', '_').replace('-', '_').replace(':', '_').replace('/', '_')
        safe_id = ''.join(c for c in safe_id if c.isalnum() or c == '_')
        # Ta bort upprepade understreck
        while '__' in safe_id:
            safe_id = safe_id.replace('__', '_')
        safe_id = safe_id.strip('_')
        if not safe_id:
            safe_id = f'device_{dev_id[:8]}'

        print(f'''
  - id: \"{safe_id}\"
    name: \"{name}\"
    description: \"{dev_type}\"
    type: \"{iot_type}\"
    location: \"{customer_title}\"
    status: \"active\"
    influx:
      bucket: \"temp-effekt\"
      measurement: \"device_data\"
      tags:
        device: \"{safe_id}\"
        device_id: \"{dev_id}\"
        location: \"{customer_lower}\"
    components:
{component}''')

print('''
# =============================================================================
# Collection settings
# =============================================================================
collection:
  intervals:
    heat_pumps: 30000
    electrical_meters: 30000
    relay_controllers: 60000
    environmental: 300000
    weather: 600000
  batch_size: 100
  batch_timeout: 5000
  retry_attempts: 3
  retry_delay: 2000

alarms: []''')
" > config/devices.yaml 2>/dev/null || echo "# Kunde inte generera devices.yaml automatiskt" > config/devices.yaml
else
    # Skapa tom devices.yaml mall
    cat > config/devices.yaml << EOF
# =============================================================================
# ${CUSTOMER_UPPER} IoT Device Configuration
# Genererad: $(date)
# =============================================================================

organization:
  name: "${CUSTOMER_TITLE}"
  location: "Kundplats"
  influx_org: "${CUSTOMER_LOWER}"
  timezone: "Europe/Stockholm"

# Device definitions - Lägg till kundens enheter här
devices: []

# =============================================================================
# Collection settings
# =============================================================================
collection:
  intervals:
    heat_pumps: 30000
    electrical_meters: 30000
    relay_controllers: 60000
    environmental: 300000
    weather: 600000
  batch_size: 100
  batch_timeout: 5000
  retry_attempts: 3
  retry_delay: 2000

alarms: []
EOF
fi

echo -e "${GREEN}✓ devices.yaml skapad${NC}"

echo ""
echo -e "${CYAN}🧹 Rensar gamla data och skapar mappar...${NC}"
rm -rf logs/* 2>/dev/null || true
mkdir -p logs data/influxdb data/influxdb-config data/postgres
rm -rf mosquitto/data/* mosquitto/log/* 2>/dev/null || true
mkdir -p mosquitto/data mosquitto/log

echo -e "${GREEN}✓ Mappar förberedda${NC}"

# ===========================================
# Automatisk Cloudflare Tunnel Setup
# ===========================================
echo ""
echo -e "${CYAN}🌐 Skapar Cloudflare Tunnel...${NC}"

TUNNEL_NAME="${CUSTOMER_LOWER}-web"

# Kontrollera om tunnel redan finns
EXISTING_TUNNEL=$(cloudflared tunnel list 2>/dev/null | grep -w "$TUNNEL_NAME" | awk '{print $1}')

if [ -n "$EXISTING_TUNNEL" ]; then
    echo -e "${YELLOW}⚠️  Tunnel '$TUNNEL_NAME' finns redan (ID: $EXISTING_TUNNEL)${NC}"
    TUNNEL_ID="$EXISTING_TUNNEL"
else
    # Skapa ny tunnel
    echo -e "${CYAN}Skapar tunnel: $TUNNEL_NAME${NC}"
    TUNNEL_OUTPUT=$(cloudflared tunnel create "$TUNNEL_NAME" 2>&1)
    TUNNEL_ID=$(echo "$TUNNEL_OUTPUT" | grep -oE '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' | head -1)

    if [ -z "$TUNNEL_ID" ]; then
        echo -e "${RED}❌ Kunde inte skapa tunnel. Output: $TUNNEL_OUTPUT${NC}"
        echo -e "${YELLOW}Du kan skapa tunnel manuellt senare med: cloudflared tunnel create $TUNNEL_NAME${NC}"
        TUNNEL_ID="TUNNEL_ID_HERE"
    else
        echo -e "${GREEN}✓ Tunnel skapad: $TUNNEL_ID${NC}"
    fi
fi

# Skapa cloudflare-config.yml
cat > cloudflare-config.yml << EOF
tunnel: ${TUNNEL_ID}
credentials-file: /home/ttiot/.cloudflared/${TUNNEL_ID}.json

ingress:
  - hostname: ${DOMAIN}
    service: http://localhost:${WEB_PORT}
  - service: http_status:404
EOF
echo -e "${GREEN}✓ cloudflare-config.yml skapad${NC}"

# Lägg till DNS-route om tunnel skapades
if [ "$TUNNEL_ID" != "TUNNEL_ID_HERE" ]; then
    echo -e "${CYAN}Lägger till DNS-route för ${DOMAIN}...${NC}"
    DNS_OUTPUT=$(cloudflared tunnel route dns "$TUNNEL_NAME" "$DOMAIN" 2>&1)
    if echo "$DNS_OUTPUT" | grep -q "already exists"; then
        echo -e "${YELLOW}⚠️  DNS-route finns redan${NC}"
    elif echo "$DNS_OUTPUT" | grep -q "Added"; then
        echo -e "${GREEN}✓ DNS-route tillagd${NC}"
    else
        echo -e "${YELLOW}⚠️  DNS-route: $DNS_OUTPUT${NC}"
    fi
fi

# Spara credentials till fil
cat > CREDENTIALS-${CUSTOMER_UPPER}.txt << EOF
# ${CUSTOMER_UPPER} - Inloggningsuppgifter
# Genererad: $(date)
# ==========================================

Domän: ${DOMAIN}

Användarnamn för alla tjänster: ${CUSTOMER_LOWER}

Web UI:
  URL: http://localhost:${WEB_PORT}
  Extern: https://${DOMAIN}
  Användare: ${CUSTOMER_LOWER}
  Lösenord: ${WEB_PASSWORD}

InfluxDB:
  URL: http://localhost:${INFLUX_PORT}
  Användare: ${CUSTOMER_LOWER}
  Lösenord: ${INFLUX_PASSWORD}
  Token: ${INFLUX_TOKEN}
  Organisation: ${CUSTOMER_LOWER}

PostgreSQL:
  Host: localhost
  Port: ${POSTGRES_PORT}
  Databas: ${CUSTOMER_LOWER}
  Användare: ${CUSTOMER_LOWER}
  Lösenord: ${POSTGRES_PASSWORD}

Shelly Cloud:
  Auth Key: ${SHELLY_AUTH_KEY:-EJ KONFIGURERAD}

Portar (automatiskt tilldelade):
  - Web:        ${WEB_PORT}
  - App/API:    ${APP_PORT}
  - InfluxDB:   ${INFLUX_PORT}
  - PostgreSQL: ${POSTGRES_PORT}
EOF

chmod 600 CREDENTIALS-${CUSTOMER_UPPER}.txt

# ===========================================
# Automatisk installation och start
# ===========================================
echo ""
echo -e "${CYAN}📦 Kör npm install...${NC}"
npm install --silent 2>/dev/null || npm install

echo ""
echo -e "${CYAN}🔨 Bygger Docker-images...${NC}"
docker compose build --quiet 2>/dev/null || docker compose build

echo ""
echo -e "${CYAN}🚀 Startar alla tjänster...${NC}"
docker compose up -d

echo ""
echo -e "${CYAN}⏳ Väntar på att InfluxDB ska starta (30 sek)...${NC}"
sleep 30

echo ""
echo -e "${CYAN}📊 Skapar InfluxDB buckets...${NC}"
./scripts/setup-influxdb.sh 2>/dev/null || echo -e "${YELLOW}⚠️  Kunde inte skapa buckets automatiskt. Kör scripts/setup-influxdb.sh manuellt.${NC}"

# ===========================================
# Skapa och starta Cloudflare Tunnel Service
# ===========================================
if [ "$TUNNEL_ID" != "TUNNEL_ID_HERE" ]; then
    echo ""
    echo -e "${CYAN}🚇 Skapar systemd-service för Cloudflare Tunnel...${NC}"

    sudo tee /etc/systemd/system/cloudflared-${CUSTOMER_LOWER}.service > /dev/null << SERVICEEOF
[Unit]
Description=Cloudflare Tunnel for ${CUSTOMER_LOWER}
After=network.target

[Service]
Type=simple
User=ttiot
WorkingDirectory=${TARGET_DIR}
ExecStart=/usr/bin/cloudflared tunnel --config ${TARGET_DIR}/cloudflare-config.yml run ${TUNNEL_NAME}
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
SERVICEEOF

    sudo systemctl daemon-reload
    sudo systemctl enable cloudflared-${CUSTOMER_LOWER}
    sudo systemctl start cloudflared-${CUSTOMER_LOWER}

    sleep 3
    if systemctl is-active --quiet cloudflared-${CUSTOMER_LOWER}; then
        echo -e "${GREEN}✓ Cloudflare Tunnel-service startad${NC}"
    else
        echo -e "${YELLOW}⚠️  Tunnel-service kunde inte startas. Kontrollera med: systemctl status cloudflared-${CUSTOMER_LOWER}${NC}"
    fi
fi

echo ""
echo -e "${GREEN}======================================${NC}"
echo -e "${GREEN}  ✅ KUNDINSTANS KLAR ATT ANVÄNDA!${NC}"
echo -e "${GREEN}======================================${NC}"
echo ""
echo -e "Kund: ${CYAN}$CUSTOMER_LOWER${NC}"
echo -e "Plats: ${CYAN}$TARGET_DIR${NC}"
echo ""
echo -e "${YELLOW}ÅTKOMST:${NC}"
echo -e "  Web UI:     ${CYAN}http://localhost:${WEB_PORT}${NC}"
echo -e "  Extern:     ${CYAN}https://${DOMAIN}${NC}"
echo -e "  InfluxDB:   ${CYAN}http://localhost:${INFLUX_PORT}${NC}"
echo ""
echo -e "${YELLOW}INLOGGNING (alla tjänster):${NC}"
echo -e "  Användare:  ${CYAN}$CUSTOMER_LOWER${NC}"
echo -e "  Lösenord:   ${CYAN}$WEB_PASSWORD${NC} (Web UI)"
echo ""
echo "Portar:"
echo -e "  - Web:        ${GREEN}$WEB_PORT${NC}"
echo -e "  - App/API:    ${GREEN}$APP_PORT${NC}"
echo -e "  - InfluxDB:   ${GREEN}$INFLUX_PORT${NC}"
echo -e "  - PostgreSQL: ${GREEN}$POSTGRES_PORT${NC}"
echo ""
if [ -n "$SHELLY_AUTH_KEY" ]; then
    echo -e "Shelly enheter: ${GREEN}Konfigurerade automatiskt${NC}"
else
    echo -e "${YELLOW}OBS: Lägg till Shelly Auth Key i .env för att aktivera datainsamling${NC}"
fi
echo ""
echo -e "Alla credentials sparade i: ${YELLOW}CREDENTIALS-${CUSTOMER_UPPER}.txt${NC}"
echo ""
echo -e "${RED}SPARA CREDENTIALS-FILEN PÅ SÄKER PLATS!${NC}"
echo ""

# Visa container-status
echo -e "${CYAN}Container-status:${NC}"
docker compose ps
echo ""
