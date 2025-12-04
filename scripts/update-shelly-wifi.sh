#!/bin/bash
# =============================================================================
# Shelly WiFi Bulk Update Script
# Uppdaterar WiFi-inställningar på alla Shelly-enheter på nätverket
# =============================================================================

# Färger för output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Kända Shelly MAC-adresser (från .env)
declare -A KNOWN_DEVICES=(
    ["08b61fcd4e6c"]="Parkgatan Sval"
    ["4855199a52cc"]="Spott Tankar"
    ["34945472bdb8"]="Tankar Viessman"
    ["441793a9cc94"]="Disk"
    ["84fce63ca784"]="Pump Kyla"
    ["ecda3bc5ce98"]="Fläkt Källare"
    ["c82e180c8b38"]="Avst Kyla"
    ["c049ef86e094"]="Tankar Ventil"
    ["4c75253417ad"]="Växelventil"
    ["80646f81a0f5"]="Diskmaskin Plug"
)

echo -e "${BLUE}==========================================${NC}"
echo -e "${BLUE}   Shelly WiFi Bulk Update Script${NC}"
echo -e "${BLUE}==========================================${NC}"
echo ""

# Kontrollera argument
if [ "$1" == "--help" ] || [ "$1" == "-h" ]; then
    echo "Användning: $0 [OPTIONS]"
    echo ""
    echo "Alternativ:"
    echo "  --scan              Skanna nätverket efter Shelly-enheter"
    echo "  --update            Uppdatera WiFi på alla hittade enheter"
    echo "  --test <IP>         Testa anslutning till en specifik enhet"
    echo "  --help              Visa denna hjälp"
    echo ""
    echo "Exempel:"
    echo "  $0 --scan                    # Hitta alla Shelly-enheter"
    echo "  $0 --update                  # Uppdatera WiFi (interaktivt)"
    echo "  $0 --test 192.168.1.100      # Testa en enhet"
    exit 0
fi

# Funktion för att skanna nätverket
scan_network() {
    echo -e "${YELLOW}Skannar nätverket efter Shelly-enheter...${NC}"
    echo ""

    # Hämta nätverksintervall
    LOCAL_IP=$(hostname -I | awk '{print $1}')
    NETWORK=$(echo $LOCAL_IP | cut -d'.' -f1-3)

    echo -e "Lokalt nätverk: ${BLUE}${NETWORK}.0/24${NC}"
    echo ""

    FOUND_DEVICES=()

    # Skanna vanliga Shelly-portar (80 för HTTP API)
    for i in {1..254}; do
        IP="${NETWORK}.${i}"

        # Snabb ping-check först
        if ping -c 1 -W 0.1 "$IP" &>/dev/null; then
            # Försök hämta Shelly info
            RESPONSE=$(curl -s --connect-timeout 1 "http://${IP}/shelly" 2>/dev/null)

            if [ ! -z "$RESPONSE" ] && echo "$RESPONSE" | grep -q "mac\|type"; then
                MAC=$(echo "$RESPONSE" | grep -o '"mac":"[^"]*"' | cut -d'"' -f4 | tr '[:upper:]' '[:lower:]')
                TYPE=$(echo "$RESPONSE" | grep -o '"type":"[^"]*"' | cut -d'"' -f4)
                MODEL=$(echo "$RESPONSE" | grep -o '"model":"[^"]*"' | cut -d'"' -f4)

                # Kolla om det är en känd enhet
                DEVICE_NAME="${KNOWN_DEVICES[$MAC]:-Okänd}"

                echo -e "${GREEN}✓ Hittade:${NC} $IP"
                echo -e "  MAC: $MAC"
                echo -e "  Typ: ${TYPE:-$MODEL}"
                echo -e "  Namn: ${BLUE}$DEVICE_NAME${NC}"
                echo ""

                FOUND_DEVICES+=("$IP|$MAC|$TYPE|$DEVICE_NAME")
            fi
        fi
    done &

    wait

    echo -e "${GREEN}Skanning klar!${NC}"
    echo -e "Hittade ${#FOUND_DEVICES[@]} Shelly-enheter"
}

# Funktion för att skanna mer effektivt med nmap om tillgängligt
scan_network_fast() {
    echo -e "${YELLOW}Skannar nätverket efter Shelly-enheter...${NC}"
    echo ""

    LOCAL_IP=$(hostname -I | awk '{print $1}')
    NETWORK=$(echo $LOCAL_IP | cut -d'.' -f1-3)

    echo -e "Lokalt nätverk: ${BLUE}${NETWORK}.0/24${NC}"
    echo ""

    # Skapa temp-fil för resultat
    TEMP_FILE=$(mktemp)

    # Hitta aktiva hosts först
    echo "Söker efter aktiva enheter..."

    # Använd arp-scan om tillgängligt, annars ping sweep
    if command -v arp-scan &>/dev/null; then
        HOSTS=$(sudo arp-scan --localnet 2>/dev/null | grep -E "([0-9]{1,3}\.){3}[0-9]{1,3}" | awk '{print $1}')
    else
        # Parallell ping sweep
        for i in {1..254}; do
            (ping -c 1 -W 0.2 "${NETWORK}.${i}" &>/dev/null && echo "${NETWORK}.${i}") &
        done | sort -u > "$TEMP_FILE"
        wait
        HOSTS=$(cat "$TEMP_FILE")
    fi

    echo ""
    echo -e "${YELLOW}Kontrollerar enheter för Shelly API...${NC}"
    echo ""

    FOUND_COUNT=0

    for IP in $HOSTS; do
        RESPONSE=$(curl -s --connect-timeout 2 "http://${IP}/shelly" 2>/dev/null)

        if [ ! -z "$RESPONSE" ] && echo "$RESPONSE" | grep -q "mac\|type\|id"; then
            MAC=$(echo "$RESPONSE" | grep -oE '"mac":"[^"]*"' | head -1 | cut -d'"' -f4 | tr '[:upper:]' '[:lower:]')
            TYPE=$(echo "$RESPONSE" | grep -oE '"type":"[^"]*"' | head -1 | cut -d'"' -f4)
            MODEL=$(echo "$RESPONSE" | grep -oE '"model":"[^"]*"' | head -1 | cut -d'"' -f4)
            APP=$(echo "$RESPONSE" | grep -oE '"app":"[^"]*"' | head -1 | cut -d'"' -f4)
            GEN=$(echo "$RESPONSE" | grep -oE '"gen":[0-9]*' | head -1 | cut -d':' -f2)

            DEVICE_NAME="${KNOWN_DEVICES[$MAC]:-Okänd}"
            DEVICE_TYPE="${TYPE:-${MODEL:-${APP:-Okänd}}}"

            echo -e "${GREEN}✓${NC} $IP"
            echo -e "  MAC: $MAC | Typ: $DEVICE_TYPE | Gen: ${GEN:-1}"
            echo -e "  Namn: ${BLUE}$DEVICE_NAME${NC}"

            # Spara till fil för senare användning
            echo "$IP|$MAC|$DEVICE_TYPE|$DEVICE_NAME|${GEN:-1}" >> "$TEMP_FILE.devices"

            ((FOUND_COUNT++))
            echo ""
        fi
    done

    rm -f "$TEMP_FILE"

    echo -e "${GREEN}==========================================${NC}"
    echo -e "${GREEN}Skanning klar! Hittade $FOUND_COUNT Shelly-enheter${NC}"
    echo -e "${GREEN}==========================================${NC}"

    if [ -f "$TEMP_FILE.devices" ]; then
        export DEVICE_LIST="$TEMP_FILE.devices"
    fi
}

# Funktion för att uppdatera WiFi
update_wifi() {
    echo -e "${YELLOW}WiFi-uppdatering${NC}"
    echo ""

    # Fråga efter nya WiFi-uppgifter
    read -p "Nytt WiFi SSID: " NEW_SSID
    read -s -p "Nytt WiFi lösenord: " NEW_PASSWORD
    echo ""
    echo ""

    if [ -z "$NEW_SSID" ]; then
        echo -e "${RED}SSID kan inte vara tomt!${NC}"
        exit 1
    fi

    echo -e "${YELLOW}VARNING: Detta kommer att ändra WiFi på alla hittade enheter!${NC}"
    echo -e "Nytt SSID: ${BLUE}$NEW_SSID${NC}"
    echo ""
    read -p "Är du säker? (ja/nej): " CONFIRM

    if [ "$CONFIRM" != "ja" ]; then
        echo "Avbryter."
        exit 0
    fi

    # Skanna först om vi inte har en lista
    if [ ! -f "$DEVICE_LIST" ]; then
        scan_network_fast
    fi

    if [ ! -f "$DEVICE_LIST" ]; then
        echo -e "${RED}Inga enheter hittades!${NC}"
        exit 1
    fi

    echo ""
    echo -e "${YELLOW}Uppdaterar WiFi-inställningar...${NC}"
    echo ""

    SUCCESS_COUNT=0
    FAIL_COUNT=0

    while IFS='|' read -r IP MAC TYPE NAME GEN; do
        echo -e "Uppdaterar ${BLUE}$NAME${NC} ($IP)..."

        # Olika API för Gen1 vs Gen2+ enheter
        if [ "$GEN" == "1" ] || [ -z "$GEN" ]; then
            # Gen1 API
            RESPONSE=$(curl -s --connect-timeout 5 \
                "http://${IP}/settings/sta?enabled=1&ssid=${NEW_SSID}&key=${NEW_PASSWORD}" 2>/dev/null)
        else
            # Gen2+ API (RPC)
            RESPONSE=$(curl -s --connect-timeout 5 \
                -X POST "http://${IP}/rpc/WiFi.SetConfig" \
                -H "Content-Type: application/json" \
                -d "{\"config\":{\"sta\":{\"ssid\":\"${NEW_SSID}\",\"pass\":\"${NEW_PASSWORD}\",\"enable\":true}}}" 2>/dev/null)
        fi

        if echo "$RESPONSE" | grep -qiE "ok|ssid|true"; then
            echo -e "  ${GREEN}✓ Lyckades!${NC}"
            ((SUCCESS_COUNT++))
        else
            echo -e "  ${RED}✗ Misslyckades: $RESPONSE${NC}"
            ((FAIL_COUNT++))
        fi

    done < "$DEVICE_LIST"

    echo ""
    echo -e "${GREEN}==========================================${NC}"
    echo -e "Klart! Lyckades: ${GREEN}$SUCCESS_COUNT${NC}, Misslyckades: ${RED}$FAIL_COUNT${NC}"
    echo -e "${GREEN}==========================================${NC}"
    echo ""
    echo -e "${YELLOW}OBS: Enheterna kommer att starta om och ansluta till det nya nätverket.${NC}"
    echo -e "${YELLOW}Se till att du också är ansluten till '$NEW_SSID' för att nå dem igen.${NC}"

    # Rensa temp-fil
    rm -f "$DEVICE_LIST"
}

# Funktion för att testa en specifik enhet
test_device() {
    local IP=$1

    echo -e "${YELLOW}Testar anslutning till $IP...${NC}"
    echo ""

    # Hämta grundinfo
    RESPONSE=$(curl -s --connect-timeout 5 "http://${IP}/shelly" 2>/dev/null)

    if [ -z "$RESPONSE" ]; then
        echo -e "${RED}Kunde inte ansluta till $IP${NC}"
        exit 1
    fi

    echo -e "${GREEN}✓ Anslutning OK!${NC}"
    echo ""
    echo "Enhetsinfo:"
    echo "$RESPONSE" | python3 -m json.tool 2>/dev/null || echo "$RESPONSE"
    echo ""

    # Hämta nuvarande WiFi-status
    echo "WiFi-status:"
    WIFI_STATUS=$(curl -s --connect-timeout 5 "http://${IP}/settings/sta" 2>/dev/null)
    if [ ! -z "$WIFI_STATUS" ]; then
        echo "$WIFI_STATUS" | python3 -m json.tool 2>/dev/null || echo "$WIFI_STATUS"
    else
        # Försök Gen2 API
        WIFI_STATUS=$(curl -s --connect-timeout 5 "http://${IP}/rpc/WiFi.GetStatus" 2>/dev/null)
        echo "$WIFI_STATUS" | python3 -m json.tool 2>/dev/null || echo "$WIFI_STATUS"
    fi
}

# Huvudlogik
case "$1" in
    --scan)
        scan_network_fast
        ;;
    --update)
        update_wifi
        ;;
    --test)
        if [ -z "$2" ]; then
            echo -e "${RED}Ange IP-adress: $0 --test <IP>${NC}"
            exit 1
        fi
        test_device "$2"
        ;;
    *)
        echo "Välj ett alternativ:"
        echo ""
        echo "  1) Skanna nätverket efter Shelly-enheter"
        echo "  2) Uppdatera WiFi på alla enheter"
        echo "  3) Testa en specifik enhet"
        echo "  4) Avsluta"
        echo ""
        read -p "Val (1-4): " CHOICE

        case $CHOICE in
            1) scan_network_fast ;;
            2) update_wifi ;;
            3)
                read -p "Ange IP-adress: " TEST_IP
                test_device "$TEST_IP"
                ;;
            4) exit 0 ;;
            *) echo "Ogiltigt val" ;;
        esac
        ;;
esac
