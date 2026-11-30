"""Guardado de fotos en disco, compartido por los módulos nuevos (unidades,
combustible, inventario). Misma idea que routers/evidencias.py: las fotos van
a MEDIA_DIR con un nombre al azar, y se sirven solo con sesión por un endpoint
dedicado — nunca se expone la ruta del disco al cliente."""
import os
import uuid

from fastapi import UploadFile, HTTPException

from .config import settings

# Solo imágenes para estas fotos (surtidor, boleta, carro, equipo). La boleta
# en papel se fotografía; no hace falta PDF aquí.
EXT_IMAGEN = {".jpg", ".jpeg", ".png", ".webp"}

# Tope de tamaño de cualquier archivo que suba el personal (8 MB). Vive aquí
# y lo importa quien lo necesite: hasta el 2026-11-29 routers/evidencias.py no
# tenía ninguno, así que había dos criterios para lo mismo.
MAX_BYTES = 8 * 1024 * 1024

# Cuánto se lee de golpe. Ni tanto que un archivo gigante llene la memoria de
# un tirón, ni tan poco que una foto normal cueste mil vueltas.
_TROZO = 64 * 1024


def leer_acotado(archivo: UploadFile, maximo: int = MAX_BYTES) -> bytes:
    """Lee el archivo subido y corta en cuanto se pasa del tope.

    En trozos y comprobando sobre la marcha, no `read()` entero y comprobar
    después, que es lo que hacía esto hasta el 2026-11-29: con un envío de
    2 GB, el tope de 8 MB se cumplía igual pero recién después de que los
    2 GB hubieran pasado por la memoria del servidor.

    413 y no 400: no es que el archivo esté mal, es que es demasiado grande,
    y es la respuesta que el navegador y la app ya entienden como tal.
    """
    trozos: list[bytes] = []
    total = 0
    while True:
        trozo = archivo.file.read(_TROZO)
        if not trozo:
            break
        total += len(trozo)
        if total > maximo:
            raise HTTPException(
                status_code=413,
                detail=f"El archivo es muy grande (máximo {maximo // (1024 * 1024)} MB)",
            )
        trozos.append(trozo)

    if total == 0:
        raise HTTPException(status_code=400, detail="El archivo está vacío")
    return b"".join(trozos)


def guardar_imagen(archivo: UploadFile, subdir: str) -> str:
    """Valida y guarda una imagen bajo MEDIA_DIR/<subdir>/. Devuelve la ruta
    absoluta en disco (para guardar en la BD). Lanza HTTPException si algo falla."""
    ext = os.path.splitext(archivo.filename or "")[1].lower()
    if ext not in EXT_IMAGEN:
        raise HTTPException(status_code=400, detail="Solo se permiten imágenes (jpg, png o webp)")

    datos = leer_acotado(archivo)

    carpeta = os.path.join(settings.MEDIA_DIR, subdir)
    os.makedirs(carpeta, exist_ok=True)
    nombre = f"{uuid.uuid4().hex}{ext}"
    ruta = os.path.join(carpeta, nombre)
    with open(ruta, "wb") as f:
        f.write(datos)
    return ruta


def borrar_imagen(ruta: str | None) -> None:
    """Borra el archivo de disco si existe. Nunca lanza."""
    if not ruta:
        return
    try:
        if os.path.isfile(ruta):
            os.remove(ruta)
    except OSError:
        pass
