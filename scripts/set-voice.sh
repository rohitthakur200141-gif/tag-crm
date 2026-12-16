#!/bin/sh
# Saves your ElevenLabs API key and Voice ID into .env.local (the CRM's private settings file).
# What you paste is hidden on screen and is never printed. Run from the CRM folder: sh scripts/set-voice.sh
set -eu
cd "$(dirname "$0")/.."
FILE=.env.local
touch "$FILE"

printf '\nPaste your ElevenLabs API key, then press Enter (it stays hidden): '
stty -echo 2>/dev/null || true
read -r KEY
stty echo 2>/dev/null || true
printf '\nPaste the Voice ID for Noor, then press Enter: '
read -r VOICE
# Remove spaces and quotes people sometimes copy along.
KEY=$(printf '%s' "$KEY" | tr -d ' \t\r\n"'"'")
VOICE=$(printf '%s' "$VOICE" | tr -d ' \t\r\n"'"'")
if [ -z "$KEY" ] || [ -z "$VOICE" ]; then echo; echo 'One of them was empty. Nothing was changed. Run it again.'; exit 1; fi

# Replace the two lines (or add them), keeping everything else in the file.
TMP=$(mktemp)
grep -v -E '^(ELEVENLABS_API_KEY|ELEVENLABS_VOICE_ID)=' "$FILE" > "$TMP" || true
printf 'ELEVENLABS_API_KEY=%s\nELEVENLABS_VOICE_ID=%s\n' "$KEY" "$VOICE" >> "$TMP"
mv "$TMP" "$FILE"
chmod 600 "$FILE"
echo
echo "Saved. Key: ${#KEY} characters. Voice ID: ${#VOICE} characters."
echo 'Now go back to the chat and say "Done".'
