#!/usr/bin/env bash
# Transforme la vidéo du coffret en séquence d'images WebP pilotée par le scroll (voir src/components/shop/ScrollUnboxing.tsx).
# Usage : scripts/extract-scroll-frames.sh meera-kinks-scroll.mp4 [meera-kinks-scroll-16x9.mp4] [images_par_seconde=12]
# Sortie : public/scroll/meera-kinks/{portrait,landscape}/0001.webp… + manifest.json (variable OUT_DIR pour changer le dossier).
set -euo pipefail
PORTRAIT="${1:?Vidéo 9:16 manquante}"; LANDSCAPE="${2:-}"; FPS="${3:-12}"
OUT="${OUT_DIR:-public/scroll/meera-kinks}"
mkdir -p "$OUT"
# Les images gardent la taille de la vidéo (le canvas les agrandit) ; qualité réglable avec Q=80.
extract() { # nom fichier → écrit les images et affiche « nombre largeur hauteur »
  rm -rf "$OUT/$1"; mkdir -p "$OUT/$1"
  ffmpeg -v error -y -i "$2" -vf "fps=$FPS" -an -c:v libwebp -quality "${Q:-72}" "$OUT/$1/%04d.webp"
  local size; size=$(ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=s=x:p=0 "$2")
  echo "$(ls "$OUT/$1" | wc -l | tr -d ' ') ${size%x*} ${size#*x}"
}
read -r PC PW PH <<< "$(extract portrait "$PORTRAIT")"
JSON="\"portrait\":{\"count\":$PC,\"width\":$PW,\"height\":$PH}"
if [ -n "$LANDSCAPE" ]; then
  read -r LC LW LH <<< "$(extract landscape "$LANDSCAPE")"
  JSON="$JSON,\"landscape\":{\"count\":$LC,\"width\":$LW,\"height\":$LH}"
fi
echo "{$JSON}" > "$OUT/manifest.json"
echo "OK : $OUT/manifest.json"; du -sh "$OUT"
