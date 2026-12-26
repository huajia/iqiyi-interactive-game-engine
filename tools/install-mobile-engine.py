"""Fetch pinned source modules and their licenses into work, without npm scripts."""
import argparse, base64, hashlib, tarfile, urllib.request
from pathlib import Path
WORK=Path(__file__).resolve().parents[1]/'work'
PACKAGES={
    'phaser': ('phaser','4.3.0','3/VFxWdV8JAS2CFrvYkvnzVb893g4fKEhFaSpcYCJZ58vxDFYrdVi8/q8dVrI0+bvYON4emLxDf2s0uirufBgQ==','src/phaser.js','LICENSE.md'),
    'babylon': ('@babylonjs/core','9.40.0','XWjjp31lrA7Oer6OmMdgoQ8Fs1Zwd9NJFhz8m4J/BX84oJ+gmzPaMQbjl2n5bQR0zwk11CFEyAleBonMw8GF3w==','Engines/engine.js','license.md'),
    'emitter': ('eventemitter3','5.0.4','mlsTRyGaPBjPedk6Bvw+aqbsXDtoAyAzm5MO7JgU+yVRyMQ5O8bD4Kcci7BS85f93veegeCPkL8R4GLClnjLFw==','index.js','LICENSE'),
    'playcanvas': ('playcanvas','2.25.0','NTZk9uXrWul3pWalhOMMtjHAAFYiRh87Wu0pDnHJa6Q0K6RfhFD4ApZZ6IahXbqVRot2tijA3kEr0MfYmulfZg==','build/playcanvas/src/index.js','LICENSE')
}
def laya():
    dest=WORK/'renderer-reference/layaair/3.4.5'
    dest.mkdir(parents=True,exist_ok=True)
    archive=dest/'source.tar.gz'
    if archive.exists(): data=archive.read_bytes()
    else:
        with urllib.request.urlopen('https://codeload.github.com/layabox/LayaAir/tar.gz/refs/tags/v3.4.5',timeout=150) as r:
            data=r.read(400*1024*1024)
    if hashlib.sha256(data).hexdigest()!='1f82fe3e9f8c924aafe70277def0352afd5a89e1f6e20a99973b07aeb24a557d':
        raise ValueError('Unexpected LayaAir source archive')
    if not archive.exists():
        with archive.open('xb') as handle: handle.write(data)
    with tarfile.open(archive,'r:gz') as tar:
        for entry in tar:
            if not entry.isfile() or not (entry.name.startswith('LayaAir-3.4.5/src/layaAir/') or entry.name=='LayaAir-3.4.5/LICENSE'):continue
            file=(dest/entry.name).resolve()
            if not file.is_relative_to(dest.resolve()):raise ValueError('Invalid source path')
            file.parent.mkdir(exist_ok=True,parents=True)
            raw=tar.extractfile(entry).read()
            if file.exists():
                if file.read_bytes()!=raw:raise ValueError('Local LayaAir sources differ')
            else:
                with file.open('xb') as handle:handle.write(raw)
    print('layaair 3.4.5',dest/'LayaAir-3.4.5/src/layaAir')
def install(kind):
    if kind=='layaair':return laya()
    if kind=='phaser':install('emitter')
    name,version,expected,js,license_file=PACKAGES[kind]
    dest=WORK/'phaser-reference' if kind=='phaser' else WORK/'renderer-reference'/name/version
    dest.mkdir(exist_ok=True,parents=True)
    archive=dest/('phaser.tgz' if kind=='phaser' else 'lib.tgz')
    if archive.exists():
        data=archive.read_bytes()
    else:
        with urllib.request.urlopen(f'https://registry.npmjs.org/{name}/-/{name.split("/")[-1]}-{version}.tgz',timeout=90) as response:
            data=response.read(100*1024*1024)
    if hashlib.sha512(data).digest()!=base64.b64decode(expected):
        raise ValueError('Unexpected package bytes')
    if not archive.exists():
        with archive.open('xb') as handle: handle.write(data)
    with tarfile.open(archive,'r:gz') as tar:
        paths={js,license_file,'package.json'}
        prefix={'playcanvas':'build/playcanvas/src/','phaser':'src/','babylon':''}.get(kind)
        if prefix is not None:
            paths.update(x.name[8:] for x in tar if x.isfile() and x.name.startswith('package/'+prefix)
                         and x.name.endswith(('.js','.json')))
        for rel in sorted(paths):
            file=dest/'package'/rel
            if not file.resolve().is_relative_to((dest/'package').resolve()): raise ValueError('Invalid target')
            file.parent.mkdir(exist_ok=True,parents=True)
            entry=tar.getmember('package/'+rel)
            if not entry.isfile(): raise ValueError('Expected a regular file')
            raw=tar.extractfile(entry).read()
            if file.exists():
                if file.read_bytes()!=raw: raise ValueError('Local runtime differs')
            else:
                with file.open('xb') as handle: handle.write(raw)
    print(kind,version,dest/'package'/js)
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('engine',choices=[*PACKAGES,'layaair'])
    install(p.parse_args().engine)
