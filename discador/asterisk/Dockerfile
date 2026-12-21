# Asterisk 20 da imagem andrius/asterisk + o codificador Vorbis (gravação em .ogg pelo MixMonitor)
FROM andrius/asterisk:20
RUN apt-get update \
 && apt-get install -y --no-install-recommends libvorbisenc2 libvorbisfile3 libogg0 \
 && rm -rf /var/lib/apt/lists/*
