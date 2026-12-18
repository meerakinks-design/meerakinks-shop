#!/usr/bin/env bash
# Transforme la vidéo du coffret en séquence d'images WebP pilotée par le scroll (voir src/components/shop/ScrollUnboxing.tsx).
# Usage : scripts/extract-scroll-frames.sh meera-kinks-scroll.mp4 [meera-kinks-scroll-16x9.mp4] [images_par_seconde=12]
# Sortie : public/scroll/<version>/{portrait,landscape}/0001.webp… + manifest.json. Lancer avec OUT_DIR=public/scroll/<version> (la <version> = SEQUENCE_VERSION de src/content/unboxing.ts).
#
# Réglages facultatifs (variables d'environnement) :
#   Q=80                          qualité WebP (72 par défaut)
#   OUT_DIR=public/scroll/<version> dossier de sortie (obligatoire)
#   LANDSCAPE_CROP=1080:608:0:656 recadrage « largeur:hauteur:x:y » de la vidéo paysage, pour retirer les bandes noires quand elle a été
#                                 exportée dans un cadre vertical 1080×1920 (vidéo 16:9 centrée : 1080×608 à y=656). Sans valeur : aucun recadrage.
#   PORTRAIT_CROP=…               même chose pour la vidéo portrait (rarement utile).
#   LANDSCAPE_END=7.0             arrêt de la vidéo paysage à cette seconde (utile si elle se termine par un fondu au noir ou par une main qui passe devant les soins).
#   PORTRAIT_END=…                même chose pour la vidéo portrait.
# Une vidéo qui se termine sur du noir franc (image vide de fin) ne donne pas d'images noires : la séquence s'arrête juste avant.
# Le dernier état de la séquence est celui que l'on voit en bas de page : il doit montrer le coffret ouvert, pas un fondu.
set -euo pipefail
PORTRAIT="${1:?Vidéo 9:16 manquante}"; LANDSCAPE="${2:-}"; FPS="${3:-12}"
OUT="${OUT_DIR:?Indiquer le dossier versionné, ex. OUT_DIR=public/scroll/2026-12-17 (voir src/content/unboxing.ts)}"
mkdir -p "$OUT"

# Secondes où commence un noir qui dure jusqu'à la fin de la vidéo (rien d'affiché s'il n'y en a pas). $1 : fichier, $2 : recadrage éventuel.
black_tail() {
  local filter="blackdetect=d=0.02:pix_th=0.15" duration log
  [ -n "${2:-}" ] && filter="crop=$2,$filter"
  duration=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$1")
  log=$(ffmpeg -hide_banner -i "$1" -vf "$filter" -an -f null - 2>&1 || true)
  printf '%s\n' "$log" | grep -o 'black_start:[0-9.]* black_end:[0-9.]*' | tail -1 \
    | awk -v d="$duration" '{ split($1, s, ":"); split($2, e, ":"); if (e[2] + 0 >= d - 0.15) print s[2] }'
}

# Les images gardent la taille de la vidéo (le canvas les agrandit) ; qualité réglable avec Q=80.
extract() { # nom fichier recadrage fin → écrit les images et affiche « nombre largeur hauteur »
  local name="$1" file="$2" crop="${3:-}" end="${4:-}" filter size
  [ -n "$end" ] || end=$(black_tail "$file" "$crop")
  filter="fps=$FPS"; [ -n "$crop" ] && filter="crop=$crop,$filter"
  rm -rf "${OUT:?}/$name"; mkdir -p "$OUT/$name"
  # -t : on s'arrête 0,02 s avant la fin demandée (ou avant le noir final détecté), pour ne pas garder une image à la limite.
  if [ -n "$end" ]; then
    ffmpeg -v error -y -i "$file" -t "$(awk -v e="$end" 'BEGIN { printf "%.3f", e - 0.02 }')" -vf "$filter" -an -c:v libwebp -quality "${Q:-72}" "$OUT/$name/%04d.webp"
  else
    ffmpeg -v error -y -i "$file" -vf "$filter" -an -c:v libwebp -quality "${Q:-72}" "$OUT/$name/%04d.webp"
  fi
  if [ -n "$crop" ]; then size=$(echo "$crop" | awk -F: '{ print $1 "x" $2 }')
  else size=$(ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=s=x:p=0 "$file"); fi
  echo "$(ls "$OUT/$name" | wc -l | tr -d ' ') ${size%x*} ${size#*x}"
}
read -r PC PW PH <<< "$(extract portrait "$PORTRAIT" "${PORTRAIT_CROP:-}" "${PORTRAIT_END:-}")"
JSON="\"portrait\":{\"count\":$PC,\"width\":$PW,\"height\":$PH}"
if [ -n "$LANDSCAPE" ]; then
  read -r LC LW LH <<< "$(extract landscape "$LANDSCAPE" "${LANDSCAPE_CROP:-}" "${LANDSCAPE_END:-}")"
  JSON="$JSON,\"landscape\":{\"count\":$LC,\"width\":$LW,\"height\":$LH}"
fi
echo "{$JSON}" > "$OUT/manifest.json"
echo "OK : $OUT/manifest.json"; cat "$OUT/manifest.json"; du -sh "$OUT"
