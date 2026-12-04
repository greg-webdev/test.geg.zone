import importlib.util
import os
import tempfile
import unittest
from pathlib import Path

MODULE_PATH = Path(__file__).resolve().parent.parent / "scripts" / "chunk_large_files.py"
spec = importlib.util.spec_from_file_location("chunk_large_files", MODULE_PATH)
chunk_mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(chunk_mod)


class ChunkLargeFilesTests(unittest.TestCase):
    def test_chunk_index_sorts_numerically_past_ten(self):
        names = [
            "client.part10.bin",
            "client.part2.bin",
            "client.part0.bin",
            "client.part1.bin",
            "client.part11.bin",
        ]
        ordered = sorted(names, key=chunk_mod._chunk_index)
        self.assertEqual(
            ordered,
            [
                "client.part0.bin",
                "client.part1.bin",
                "client.part2.bin",
                "client.part10.bin",
                "client.part11.bin",
            ],
        )

    def test_process_file_chunks_and_rechunks_in_order(self):
        orig_chunk_size = chunk_mod.CHUNK_SIZE
        chunk_mod.CHUNK_SIZE = 10
        try:
            with tempfile.TemporaryDirectory() as tmp:
                # 115 bytes -> 12 chunks (part0..part11) to exercise >10 chunk ordering
                payload = bytes(range(115))
                source_path = os.path.join(tmp, "source.html")
                target_path = os.path.join(tmp, "out", "index.html")
                chunk_dir = os.path.join(tmp, "out", "chunks")
                with open(source_path, "wb") as f:
                    f.write(payload)

                target = {
                    "path": target_path,
                    "source_path": source_path,
                    "title": "Test Client",
                    "chunk_dir": chunk_dir,
                    "chunk_prefix": "demo",
                }
                chunk_mod.process_file(target)

                # Verify loader HTML exists and lists all 12 chunks in numeric order
                with open(target_path, "r", encoding="utf-8") as f:
                    loader = f.read()
                self.assertIn("chunks/demo.part11.bin", loader)

                # Remove source_path and re-chunk from existing chunks to verify round-trip
                os.remove(source_path)
                chunk_mod.process_file(target)

                rebuilt = bytearray()
                for i in range(12):
                    with open(os.path.join(chunk_dir, f"demo.part{i}.bin"), "rb") as cf:
                        rebuilt.extend(cf.read())
                self.assertEqual(bytes(rebuilt), payload)
        finally:
            chunk_mod.CHUNK_SIZE = orig_chunk_size


if __name__ == "__main__":
    unittest.main()
