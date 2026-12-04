import json
import math
import os

CHUNK_SIZE = 20 * 1024 * 1024  # 20 MiB (strictly under 25 MB)

TARGET_FILES = [
    {
        "path": os.path.join("mc2", "mods", "astra", "index.html"),
        "source_path": os.path.join("mc2", "mods", "astra", "full_astra.html"),
        "title": "Astra Client 1.2 (Coded by Greg)",
        "chunk_dir": os.path.join("mc2", "mods", "astra", "chunks"),
        "chunk_prefix": "astra"
    },
    {
        "path": os.path.join("mc2", "mods", "hyperclient", "index.html"),
        "source_path": os.path.join("mc2", "mods", "hyperclient", "full_hyperclient.html"),
        "title": "Geg's 1.20 HyperClient",
        "chunk_dir": os.path.join("mc2", "mods", "hyperclient", "chunks"),
        "chunk_prefix": "hyperclient"
    },
    {
        "path": os.path.join("mc2", "my", "1.8.html"),
        "title": "Eaglercraft 1.8.8 (EaglerForge Mod Loader)",
        "chunk_dir": os.path.join("mc2", "my", "chunks"),
        "chunk_prefix": "1.8"
    },
    {
        "path": os.path.join("mc2", "vanilla", "1.8.html"),
        "title": "Minecraft 1.8 (EaglercraftX)",
        "chunk_dir": os.path.join("mc2", "vanilla", "chunks"),
        "chunk_prefix": "1.8"
    }
]

LOADER_TEMPLATE = """<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>{title}</title>
    <style>
        * {{ box-sizing: border-box; margin: 0; padding: 0; }}
        body {{
            background-color: #0b0e14;
            color: #e6edf3;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            display: flex;
            align-items: center;
            justify-content: center;
            min-height: 100vh;
            overflow: hidden;
            user-select: none;
        }}
        .container {{
            text-align: center;
            max-width: 480px;
            width: 90%;
            padding: 32px 24px;
            background: rgba(22, 27, 34, 0.9);
            border: 1px solid rgba(255, 255, 255, 0.1);
            border-radius: 16px;
            box-shadow: 0 12px 40px rgba(0, 0, 0, 0.6);
            backdrop-filter: blur(12px);
        }}
        h1 {{
            font-size: 1.35rem;
            font-weight: 600;
            margin-bottom: 8px;
            color: #58a6ff;
            letter-spacing: -0.01em;
        }}
        p {{
            font-size: 0.88rem;
            color: #8b949e;
            margin-bottom: 24px;
        }}
        .progress-box {{
            width: 100%;
            height: 10px;
            background: #21262d;
            border-radius: 6px;
            overflow: hidden;
            position: relative;
            margin-bottom: 12px;
        }}
        .progress-bar {{
            height: 100%;
            width: 0%;
            background: linear-gradient(90deg, #1f6feb, #2ea043);
            border-radius: 6px;
            transition: width 0.15s ease;
            box-shadow: 0 0 12px rgba(46, 160, 67, 0.5);
        }}
        .status {{
            font-size: 0.82rem;
            color: #7d8590;
            display: flex;
            justify-content: space-between;
        }}
        .error {{
            color: #f85149;
            margin-top: 16px;
            font-size: 0.85rem;
            display: none;
        }}
        button {{
            margin-top: 14px;
            padding: 8px 18px;
            background: #238636;
            color: #fff;
            border: none;
            border-radius: 6px;
            font-size: 0.85rem;
            cursor: pointer;
            font-weight: 500;
        }}
        button:hover {{ background: #2ea043; }}
    </style>
</head>
<body>
    <div class="container">
        <h1>{title}</h1>
        <p>Loading game client from chunks...</p>
        <div class="progress-box">
            <div id="bar" class="progress-bar"></div>
        </div>
        <div class="status">
            <span id="label">Initializing...</span>
            <span id="percent">0%</span>
        </div>
        <div id="err" class="error">
            Failed to download client chunks. <br/>
            <button onclick="location.reload()">Retry</button>
        </div>
    </div>
    <script>
        (async function() {{
            const chunks = {chunks_json};
            const totalBytes = {total_bytes};
            const bar = document.getElementById('bar');
            const label = document.getElementById('label');
            const percent = document.getElementById('percent');
            const errBox = document.getElementById('err');
            
            const chunkSizes = new Array(chunks.length).fill(0);
            
            function updateProgress() {{
                const downloaded = chunkSizes.reduce((a, b) => a + b, 0);
                const pct = Math.min(99, Math.round((downloaded / totalBytes) * 100));
                bar.style.width = pct + '%';
                percent.textContent = pct + '%';
                label.textContent = `Downloading (${{(downloaded / 1048576).toFixed(1)}} / ${{(totalBytes / 1048576).toFixed(1)}} MB)...`;
            }}
            
            try {{
                const downloads = chunks.map(async (url, idx) => {{
                    const res = await fetch(url, {{ cache: "default" }});
                    if (!res.ok) throw new Error(`HTTP ${{res.status}} on ${{url}}`);
                    
                    const reader = res.body ? res.body.getReader() : null;
                    if (!reader) {{
                        const buf = await res.arrayBuffer();
                        chunkSizes[idx] = buf.byteLength;
                        updateProgress();
                        return buf;
                    }}
                    
                    const list = [];
                    let received = 0;
                    while (true) {{
                        const {{ done, value }} = await reader.read();
                        if (done) break;
                        list.push(value);
                        received += value.byteLength;
                        chunkSizes[idx] = received;
                        updateProgress();
                    }}
                    
                    const merged = new Uint8Array(received);
                    let off = 0;
                    for (const part of list) {{
                        merged.set(part, off);
                        off += part.byteLength;
                    }}
                    return merged.buffer;
                }});
                
                const buffers = await Promise.all(downloads);
                bar.style.width = '100%';
                percent.textContent = '100%';
                const blob = new Blob(buffers, {{ type: 'text/html;charset=utf-8' }});
                const blobUrl = URL.createObjectURL(blob);
                
                const iframe = document.createElement('iframe');
                iframe.src = blobUrl;
                iframe.allow = "fullscreen";
                iframe.style = "position:fixed;top:0;left:0;width:100vw;height:100vh;border:none;margin:0;padding:0;display:block;z-index:9999;background:#000;";
                
                document.body.innerHTML = '';
                document.body.appendChild(iframe);
                iframe.focus();
            }} catch (err) {{
                console.error(err);
                label.textContent = 'Download failed';
                errBox.style.display = 'block';
            }}
        }})();
    </script>
</body>
</html>
"""

def _chunk_index(filepath):
    name = os.path.basename(filepath)
    try:
        return int(name.rsplit(".part", 1)[1].removesuffix(".bin"))
    except (IndexError, ValueError):
        return 0


def process_file(target):
    full_path = os.path.abspath(target["path"])
    source_path = os.path.abspath(target["source_path"]) if target.get("source_path") else None
    chunk_dir = os.path.abspath(target["chunk_dir"])
    has_source = bool(source_path and os.path.exists(source_path))
    has_target = os.path.exists(full_path)

    if not has_source and not has_target:
        print(f"Skipping {full_path}: neither target nor source file exists")
        return

    print(f"Processing {target['path']}...")

    if has_source:
        with open(source_path, "rb") as f:
            data = f.read()
    else:
        chunk_files = (
            sorted(
                [
                    os.path.join(chunk_dir, f)
                    for f in os.listdir(chunk_dir)
                    if f.startswith(f"{target['chunk_prefix']}.part") and f.endswith(".bin")
                ],
                key=_chunk_index,
            )
            if os.path.exists(chunk_dir)
            else []
        )
        if chunk_files:
            data = bytearray()
            for cf in chunk_files:
                with open(cf, "rb") as f_in:
                    data.extend(f_in.read())
        else:
            with open(full_path, "rb") as f:
                data = f.read()

    # Clean existing chunks in chunk_dir
    os.makedirs(chunk_dir, exist_ok=True)
    for f in os.listdir(chunk_dir):
        if f.startswith(target["chunk_prefix"]) and f.endswith(".bin"):
            os.remove(os.path.join(chunk_dir, f))

    num_chunks = math.ceil(len(data) / CHUNK_SIZE)
    chunk_rel_paths = []
    html_dir = os.path.dirname(full_path)
    os.makedirs(html_dir, exist_ok=True)

    for i in range(num_chunks):
        start = i * CHUNK_SIZE
        end = min((i + 1) * CHUNK_SIZE, len(data))
        chunk_data = data[start:end]

        chunk_name = f"{target['chunk_prefix']}.part{i}.bin"
        chunk_path = os.path.join(chunk_dir, chunk_name)

        with open(chunk_path, "wb") as f_out:
            f_out.write(chunk_data)

        rel_to_html = os.path.relpath(chunk_path, html_dir).replace("\\", "/")
        chunk_rel_paths.append(rel_to_html)
        print(f"  Wrote chunk {i+1}/{num_chunks}: {chunk_name} ({len(chunk_data):,} bytes)")

    chunks_json = json.dumps(chunk_rel_paths)
    loader_html = LOADER_TEMPLATE.format(
        title=target["title"],
        chunks_json=chunks_json,
        total_bytes=len(data)
    )

    with open(full_path, "w", encoding="utf-8") as f:
        f.write(loader_html)

    print(f"  Replaced {target['path']} with embedded combiner loader ({len(loader_html):,} bytes)")

if __name__ == "__main__":
    for t in TARGET_FILES:
        process_file(t)
    print("\nAll target files processed successfully!")
