#!/bin/bash

# Network Scanner för Parkgatan System
# Skannar nätverket och hittar alla enheter

echo "======================================"
echo "   Parkgatan Nätverk Scanner"
echo "   $(date)"
echo "======================================"

# Nätverksinformation
echo -e "\n📡 NÄTVERKSINFORMATION:"
echo "------------------------"
ip addr show wlp3s0 | grep "inet " | awk '{print "IP-adress: " $2}'
ip route | grep default | awk '{print "Gateway: " $3}'
echo "DNS-servrar:"
cat /etc/resolv.conf | grep nameserver | awk '{print "  " $2}'

# WiFi-information
echo -e "\n📶 WiFi-STATUS:"
echo "------------------------"
iwconfig wlp3s0 2>/dev/null | grep -E "ESSID|Quality|Bit Rate" | sed 's/^[ \t]*//'

# Skanna nätverk
echo -e "\n🔍 SKANNAR NÄTVERK (192.168.0.0/24):"
echo "------------------------"
echo "Detta kan ta några sekunder..."

# Lista aktiva enheter
echo -e "\n✅ AKTIVA ENHETER:"
echo "------------------------"
# Använd arp-scan om tillgängligt, annars nmap eller ping
if command -v arp-scan &> /dev/null; then
    sudo arp-scan -l 2>/dev/null | grep -E "192.168.0" | awk '{print $1 "\t" $2 "\t" $3}'
elif command -v nmap &> /dev/null; then
    nmap -sn 192.168.0.0/24 2>/dev/null | grep -E "Nmap scan report|MAC Address" | sed 'N;s/\n/ /'
else
    for i in {1..254}; do
        (ping -c 1 -W 1 192.168.0.$i &>/dev/null && echo "192.168.0.$i är aktiv") &
    done
    wait
fi

# Docker-status
echo -e "\n🐳 DOCKER-TJÄNSTER:"
echo "------------------------"
docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}" | grep -E "parkgatan|grafana|influx|mqtt"

# Port-status
echo -e "\n🔌 ÖPPNA PORTAR:"
echo "------------------------"
ss -tulpn 2>/dev/null | grep LISTEN | grep -E "3000|3002|8086|1884" | awk '{print $5 "\t" $1}'

# Shelly-enheter (om API är tillgängligt)
echo -e "\n🏠 SHELLY-ENHETER:"
echo "------------------------"
# Försök hitta Shelly-enheter via mDNS
avahi-browse -t -r _http._tcp 2>/dev/null | grep -i shelly | awk '{print $4}'

echo -e "\n======================================"
echo "Skanning klar! $(date)"
echo "======================================"

# Spara resultat
LOGFILE="/home/ttiot/TTIOT/parkgatan.1.1.0/logs/network-scan-$(date +%Y%m%d-%H%M%S).log"
echo "Sparar resultat till: $LOGFILE"