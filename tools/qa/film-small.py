"""Optional offline word timing for the exact edited audio. No weight downloads."""
import hashlib, json, os, subprocess, sys, tempfile
from pathlib import Path

def transcribe(plan, out):
    data=json.loads(plan.read_text('utf-8-sig'))
    rows=[row for row in data['clips'].values() if row.get('speech')]
    if not rows:
        return
    root=Path(data.get('root','.')).resolve()
    folder=Path(os.environ['QA_WHISPER_SMALL']).resolve(strict=True)
    weights=folder/'model.bin'
    if not weights.is_file():
        raise ValueError('QA_WHISPER_SMALL must point to a local faster-whisper-small directory')
    words_dir=out/'words'
    words_dir.mkdir(parents=True,exist_ok=True)
    if words_dir.resolve()!=words_dir:
        raise ValueError('Linked transcript directory')
    os.environ.update(HF_HOME=str(out/'hf'),HF_HUB_OFFLINE='1',OMP_NUM_THREADS='3')
    revision=folder.name
    model=None
    for row in rows:
        clip=(root/row.get('audio',row['file'])).resolve(strict=True)
        if not clip.is_relative_to(root):
            raise ValueError('Unexpected media path')
        digest=hashlib.sha256(clip.read_bytes()).hexdigest()
        path=words_dir/(digest+'.json')
        if path.is_symlink():
            raise ValueError('Linked transcript')
        if path.exists():
            previous=json.loads(path.read_text('utf-8'))
            if (previous.get('revision')==revision and previous.get('sha256')==digest and
                previous.get('model')=='faster-whisper-small' and isinstance(previous.get('words'),list)):
                continue
        if model is None:
            from faster_whisper import WhisperModel
            import numpy as np
            model=WhisperModel(str(folder),device='cpu',compute_type='int8',cpu_threads=4,local_files_only=True)
        pcm=subprocess.check_output([os.environ.get('QA_FFMPEG','ffmpeg'),'-nostdin','-v','error',
            '-i',str(clip),'-vn','-ac','1','-ar','16000','-f','f32le','-'])
        segs,_=model.transcribe(np.frombuffer(pcm,dtype=np.float32),language='zh',beam_size=3,
            temperature=0,condition_on_previous_text=False,word_timestamps=True)
        words=[[word.word.strip(),round(word.start,3),round(word.end,3)] for seg in segs for word in (seg.words or [])]
        result=dict(sha256=digest,model='faster-whisper-small',revision=revision,words=words)
        with tempfile.NamedTemporaryFile(dir=words_dir,mode='w',encoding='utf-8',delete=False) as handle:
            tmp=Path(handle.name)
            json.dump(result,handle,ensure_ascii=False)
        tmp.replace(path)

if __name__=='__main__':
    transcribe(Path(sys.argv[1]).resolve(),Path(sys.argv[2]).resolve())
