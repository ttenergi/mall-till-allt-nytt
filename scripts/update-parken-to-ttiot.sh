#!/bin/bash
# =============================================================================
# Ändra WiFi från "Parken" till "TTiot.P" på alla parkgatan-enheter
# Kör detta script från en dator ansluten till Parken-nätverket (192.168.50.x)
# =============================================================================

NEW_SSID="TTiot.P"
NEW_PASSWORD="TTenerg1!B"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

echo -e "${BLUE}==========================================${NC}"
echo -e "${BLUE}   Parkgatan WiFi Update Script${NC}"
echo -e "${BLUE}   Parken -> TTiot.P${NC}"
echo -e "${BLUE}==========================================${NC}"
echo ""

# Kontrollera att vi är på rätt nätverk
LOCAL_IP=$(hostname -I | awk '{print $1}')
if [[ ! "$LOCAL_IP" =~ ^192\.168\.50\. ]]; then
    echo -e "${RED}VARNING: Du verkar inte vara på Parken-nätverket (192.168.50.x)${NC}"
    echo -e "Din IP: $LOCAL_IP"
    echo ""
    read -p "Vill du fortsätta ändå? (ja/nej): " CONFIRM
    if [ "$CONFIRM" != "ja" ]; then
        echo "Avbryter."
        exit 1
    fi
fi

echo -e "${YELLOW}Detta script kommer att ändra WiFi till:${NC}"
echo -e "  SSID: ${BLUE}$NEW_SSID${NC}"
echo -e "  Lösenord: ${BLUE}$NEW_PASSWORD${NC}"
echo ""
echo -e "${YELLOW}VARNING: Efter ändringen kommer enheterna att starta om${NC}"
echo -e "${YELLOW}och ansluta till det nya nätverket!${NC}"
echo ""
read -p "Vill du fortsätta? (ja/nej): " CONFIRM
if [ "$CONFIRM" != "ja" ]; then
    echo "Avbryter."
    exit 0
fi

echo ""
echo -e "${YELLOW}Uppdaterar enheter...${NC}"
echo ""

SUCCESS=0
FAIL=0

# Funktion för Gen2+ enheter
update_gen2() {
    local IP=$1
    local NAME=$2

    echo -n -e "Uppdaterar ${BLUE}$NAME${NC} ($IP)... "

    RESPONSE=$(curl -s --connect-timeout 5 -X POST \
        "http://${IP}/rpc/WiFi.SetConfig" \
        -H "Content-Type: application/json" \
        -d "{\"config\":{\"sta\":{\"ssid\":\"${NEW_SSID}\",\"pass\":\"${NEW_PASSWORD}\",\"enable\":true}}}" 2>/dev/null)

    if echo "$RESPONSE" | grep -qi "restart_required\|true\|null"; then
        echo -e "${GREEN}✓ OK${NC}"
        ((SUCCESS++))
        return 0
    else
        echo -e "${RED}✗ FEL: $RESPONSE${NC}"
        ((FAIL++))
        return 1
    fi
}

# Funktion för Gen1 enheter
update_gen1() {
    local IP=$1
    local NAME=$2

    echo -n -e "Uppdaterar ${BLUE}$NAME${NC} ($IP) [Gen1]... "

    RESPONSE=$(curl -s --connect-timeout 5 \
        "http://${IP}/settings/sta?enabled=1&ssid=${NEW_SSID}&key=${NEW_PASSWORD}" 2>/dev/null)

    if echo "$RESPONSE" | grep -qi "ssid\|enabled"; then
        echo -e "${GREEN}✓ OK${NC}"
        ((SUCCESS++))
        return 0
    else
        echo -e "${RED}✗ FEL: $RESPONSE${NC}"
        ((FAIL++))
        return 1
    fi
}

# ===== GEN2+ ENHETER =====
echo -e "${YELLOW}--- Gen2+ Enheter ---${NC}"
update_gen2 "192.168.50.48" "Parkgatan Sval (08b61fcd4e6c)"
update_gen2 "192.168.50.141" "Disk (441793a9cc94)"
update_gen2 "192.168.50.49" "Fläkt Källare (ecda3bc5ce98)"
update_gen2 "192.168.50.85" "Avst Kyla (c82e180c8b38)"
update_gen2 "192.168.50.31" "Spott Tankar (4855199a52cc)"
update_gen2 "192.168.50.140" "Tankar Ventil (c049ef86e094)"

echo ""
echo -e "${YELLOW}--- Gen1 Enheter ---${NC}"
# ===== GEN1 ENHETER =====
update_gen1 "192.168.50.163" "Tankar Viessman (34945472bdb8)"
update_gen1 "192.168.50.4" "Diskmaskin Plug (80646f81a0f5)"
update_gen1 "192.168.50.252" "Växelventil (4c75253417ad)"

echo ""
echo -e "${GREEN}==========================================${NC}"
echo -e "Klart!"
echo -e "  Lyckades: ${GREEN}$SUCCESS${NC}"
echo -e "  Misslyckades: ${RED}$FAIL${NC}"
echo -e "${GREEN}==========================================${NC}"
echo ""

if [ $SUCCESS -gt 0 ]; then
    echo -e "${YELLOW}Enheterna startar nu om och ansluter till '$NEW_SSID'${NC}"
    echo -e "${YELLOW}Byt till '$NEW_SSID' för att nå dem igen.${NC}"
fi

if [ $FAIL -gt 0 ]; then
    echo ""
    echo -e "${RED}Några enheter misslyckades. Möjliga orsaker:${NC}"
    echo "  - Enheten är offline eller har annan IP"
    echo "  - Enheten sover (batteridrivna enheter)"
    echo "  - Nätverksproblem"
    echo ""
    echo "Tips: Kör scriptet igen eller uppdatera manuellt via Shelly-appen"
fi
