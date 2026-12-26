import sys,cv2
def render(url):
    decoder=cv2.QRCodeDetector()
    for level in (cv2.QRCodeEncoder_CORRECT_LEVEL_M,cv2.QRCodeEncoder_CORRECT_LEVEL_Q,
                  cv2.QRCodeEncoder_CORRECT_LEVEL_H,cv2.QRCodeEncoder_CORRECT_LEVEL_L):
        params=cv2.QRCodeEncoder_Params()
        params.correction_level=level
        params.mode=cv2.QRCodeEncoder_MODE_BYTE
        a=cv2.QRCodeEncoder_create(params).encode(url)
        a=cv2.copyMakeBorder(a,4,4,4,4,cv2.BORDER_CONSTANT,value=255)
        for scale in (10,8):
            view=cv2.resize(a,None,fx=scale,fy=scale,interpolation=cv2.INTER_NEAREST)
            ok,data=cv2.imencode('.png',view)
            if ok and decoder.detectAndDecode(cv2.imdecode(data,cv2.IMREAD_GRAYSCALE))[0]==url:
                return data.tobytes()
    raise ValueError('QR validation failed')
if __name__=='__main__':
    sys.stdout.buffer.write(render(sys.stdin.read().strip()))
