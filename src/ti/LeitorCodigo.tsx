import { useEffect, useRef, useState } from 'react'

// Lê código de barras (EAN, Code 128…) ou QR pela câmera do celular.
// Usa o leitor nativo do navegador quando existe (Android/Chrome) e, senão, a biblioteca ZXing (iPhone).
export function BotaoLerCodigo({ onLido, texto = '📷 Ler com a câmera' }: { onLido: (codigo: string) => void; texto?: string }) {
  const [aberto, setAberto] = useState(false)
  return (
    <>
      <button type="button" className="botao-sec" style={{ minHeight: 48, flex: '0 0 auto' }} onClick={() => setAberto(true)}>{texto}</button>
      {aberto && <Leitor fechar={() => setAberto(false)} lido={(c) => { setAberto(false); onLido(c) }} />}
    </>
  )
}

function Leitor({ fechar, lido }: { fechar: () => void; lido: (c: string) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [erro, setErro] = useState('')

  useEffect(() => {
    let parar = () => {}
    let vivo = true
    async function iniciar() {
      try {
        const BD = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> } }).BarcodeDetector
        if (BD) {
          const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
          if (!vivo) { stream.getTracks().forEach((t) => t.stop()); return }
          const v = video.current!
          v.srcObject = stream
          await v.play()
          const det = new BD({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'qr_code'] })
          let rodando = true
          parar = () => { rodando = false; stream.getTracks().forEach((t) => t.stop()) }
          const loop = async () => {
            if (!rodando) return
            try { const r = await det.detect(v); if (r[0]?.rawValue) { parar(); lido(r[0].rawValue); return } } catch { /* tenta de novo */ }
            setTimeout(loop, 200)
          }
          loop()
        } else {
          const { BrowserMultiFormatReader } = await import('@zxing/browser')
          const leitor = new BrowserMultiFormatReader()
          const ctrl = await leitor.decodeFromVideoDevice(undefined, video.current!, (res) => {
            if (res) { ctrl.stop(); lido(res.getText()) }
          })
          parar = () => ctrl.stop()
          if (!vivo) parar()
        }
      } catch {
        setErro('Não consegui abrir a câmera. Libere o acesso à câmera no navegador e tente de novo.')
      }
    }
    iniciar()
    return () => { vivo = false; parar() }
  }, [])

  return (
    <div role="dialog" aria-label="Ler código de barras" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.9)', zIndex: 1000, display: 'grid', placeItems: 'center', padding: 16 }}>
      <div style={{ width: '100%', maxWidth: 480, display: 'grid', gap: 12 }}>
        <div style={{ position: 'relative', borderRadius: 12, overflow: 'hidden', background: '#000' }}>
          <video ref={video} playsInline muted style={{ width: '100%', display: 'block' }} />
          <div style={{ position: 'absolute', left: '10%', right: '10%', top: '45%', height: 2, background: '#ff3b30', boxShadow: '0 0 8px #ff3b30' }} />
        </div>
        <span style={{ color: '#fff', textAlign: 'center' }}>{erro || 'Aponte a câmera para o código de barras'}</span>
        <button type="button" className="botao" onClick={fechar}>Cancelar</button>
      </div>
    </div>
  )
}
