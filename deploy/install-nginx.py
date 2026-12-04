"""Add the persistence route to the existing expand HTTPS vhost, preserving a backup."""
from pathlib import Path
from datetime import datetime, timezone
import re
import shutil
import subprocess

target = Path('/etc/nginx/sites-available/expand.azhamrosli.com')
include = '    include /opt/mengai-persistence/deploy/persistence.nginx.conf;'
original = target.read_text()
if include not in original:
    insertion = None
    for match in re.finditer(r'\bserver\s*\{', original):
        depth = 1
        end = match.end()
        while depth and end < len(original):
            depth += (original[end] == '{') - (original[end] == '}')
            end += 1
        block = original[match.end():end]
        if re.search(r'server_name\s+expand\.azhamrosli\.com\s*;', block) and re.search(r'listen\s+(?:\[::\]:)?443\b', block):
            if insertion is not None:
                raise RuntimeError('Multiple matching HTTPS server blocks; no changes made.')
            insertion = match.end()
    if insertion is None:
        raise RuntimeError('Expected HTTPS server block missing; no changes made.')
    backup = target.with_name(target.name + '.mengai-' + datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ') + '.bak')
    shutil.copy2(target, backup)
    target.write_text(original[:insertion] + '\n' + include + '\n' + original[insertion:])
    try:
        subprocess.run(['nginx', '-t'], check=True)
        subprocess.run(['systemctl', 'reload', 'nginx'], check=True)
    except Exception:
        shutil.copy2(backup, target)
        raise
    print('Added persistence HTTPS route; original configuration backed up.')
else:
    subprocess.run(['nginx', '-t'], check=True)
    print('Persistence HTTPS route already installed.')
