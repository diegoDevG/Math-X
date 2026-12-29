#!/usr/bin/env python3
"""
Generate Colombian Spanish (es-CO) neural audio packs for Math-X using edge-tts.

Generates both:
  - salome  (es-CO-SalomeNeural)
  - gonzalo (es-CO-GonzaloNeural)

Output directory: public/audio/<voice_id>/<clip_id>.mp3
"""

import asyncio
import os
from pathlib import Path
import edge_tts

ROOT = Path(__file__).resolve().parent.parent
AUDIO_DIR = ROOT / "public" / "audio"

VOICES = {
    "salome": "es-CO-SalomeNeural",
    "gonzalo": "es-CO-GonzaloNeural",
}


def build_manifest() -> dict[str, str]:
    clips: dict[str, str] = {}

    # 1. Equations for tables 1..12 normal (a x b) and inverted (b x a)
    equation_pairs: set[tuple[int, int]] = set()
    for table in range(1, 13):
        for factor in range(0, 11):
            equation_pairs.add((table, factor))  # normal
            equation_pairs.add((factor, table))  # inverted

    for left, right in sorted(equation_pairs):
        clips[f"eq_{left}_{right}"] = f"{left} por {right}... {left * right}."

    # 2. Quiz questions (1..12 x 0..10)
    for left in range(1, 13):
        for right in range(0, 11):
            clips[f"q_{left}_{right}"] = f"¿Cuánto es {left} por {right}?"

    # 3. Learn mode milestones
    clips["milestone_normal_0"] = "¡Fácil, verdad? ¡Vamos de nuevo, ahora hasta el cinco!"
    clips["milestone_normal_1"] = "¡Muy bien! Ahora un poco más."
    clips["milestone_normal_2"] = "¡Casi terminamos! Vamos por la ronda completa."
    clips["milestone_normal_3"] = (
        "¡Felicitaciones! ¿Qué tal ahora al revés? "
        "Tranquilo, el resultado es exactamente el mismo."
    )
    clips["milestone_inverted_0"] = "¡Ves que es igual! ¡Vamos de nuevo!"
    clips["milestone_inverted_1"] = "¡Excelente ritmo! Ahora un poco más."
    clips["milestone_inverted_2"] = "¡Casi terminamos! Última ronda."

    # 4. Learn completion per table
    for table in range(1, 13):
        clips[f"learn_done_{table}"] = (
            f"¡Felicitaciones! Completaste toda la tabla del {table}, "
            f"normal y al revés. ¡Ahora puedes probar cuánto sabes!"
        )

    # 5. Quiz praise
    praise = [
        "¡Bien!",
        "¡Excelente!",
        "¡Genial!",
        "¡Muy bien!",
        "¡Súper!",
        "¡Perfecto!",
    ]
    for idx, text in enumerate(praise):
        clips[f"praise_{idx}"] = text

    # 6. Retry & preview
    clips["retry"] = "¿Seguro? ¡Intenta de nuevo!"
    clips["preview"] = "¡Hola! 3 por 4... 12. ¡Lo estás haciendo genial!"

    # 7. Quiz summaries
    clips["end_expert_perfect"] = (
        "¡Guau! ¡Eres un súper experto! Respondiste todo perfecto sin ningún error."
    )
    clips["end_expert_good"] = (
        "¡Buen trabajo! Eres todo un experto. Sigue practicando así."
    )
    clips["end_expert_retry"] = (
        "¡Buen intento! Revisa el módulo de aprender y vuelve a intentarlo. ¡Tú puedes!"
    )
    clips["end_table_perfect"] = (
        "¡Excelente trabajo! Ya dominas esta tabla con tres estrellas perfectas."
    )
    clips["end_table_good"] = (
        "¡Muy bien! Te faltó muy poquito para dominarla al cien por ciento. ¡Inténtalo una vez más!"
    )
    clips["end_table_ok"] = (
        "¡Vas por buen camino! Practica un poco más en el módulo de aprender y volverás más fuerte."
    )
    clips["end_table_start"] = (
        "¡Apenas empiezas, ánimo! Repasa esta tabla en el módulo de aprender y verás qué fácil es."
    )

    return clips


async def generate_one(
    sem: asyncio.Semaphore,
    voice_name: str,
    clip_id: str,
    text: str,
    out_path: Path,
) -> tuple[str, bool]:
    if out_path.exists() and out_path.stat().st_size > 200:
        return clip_id, True

    async with sem:
        for attempt in range(4):
            try:
                communicate = edge_tts.Communicate(text=text, voice=voice_name)
                tmp_path = out_path.with_suffix(".mp3.tmp")
                await communicate.save(str(tmp_path))
                if tmp_path.exists() and tmp_path.stat().st_size > 200:
                    os.replace(tmp_path, out_path)
                    return clip_id, True
            except Exception as exc:
                if attempt == 3:
                    print(f"[ERROR] {voice_name} {clip_id}: {exc}")
                    return clip_id, False
                await asyncio.sleep(0.8 * (attempt + 1))
    return clip_id, False


async def generate_voice_pack(voice_id: str, voice_name: str, manifest: dict[str, str]) -> int:
    voice_dir = AUDIO_DIR / voice_id
    voice_dir.mkdir(parents=True, exist_ok=True)
    sem = asyncio.Semaphore(10)

    tasks = [
        generate_one(sem, voice_name, clip_id, text, voice_dir / f"{clip_id}.mp3")
        for clip_id, text in manifest.items()
    ]
    results = await asyncio.gather(*tasks)
    ok = sum(1 for _, success in results if success)
    failed = len(results) - ok
    print(f"Voice '{voice_id}' ({voice_name}): {ok}/{len(results)} generated ({failed} failed)")
    return failed


async def main() -> None:
    manifest = build_manifest()
    print(f"Total clips per voice: {len(manifest)}")
    total_failed = 0
    for voice_id, voice_name in VOICES.items():
        total_failed += await generate_voice_pack(voice_id, voice_name, manifest)
    if total_failed > 0:
        raise SystemExit(f"Failed to generate {total_failed} clips")
    print("All Colombian Spanish neural audio packs generated successfully!")


if __name__ == "__main__":
    asyncio.run(main())
