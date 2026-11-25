import { useState } from 'react'
import { GitBranch } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { acervoService } from './acervo.service'
import { VisorPdf } from './VisorPdf'
import { SeguimientoSgdModal } from './seguimiento/SeguimientoSgdModal'
import type { DocumentoSgd } from '@/types/acervo'

interface VisorPdfSgdProps {
  acervoId: number
  documento: DocumentoSgd
  onClose: () => void
}

/**
 * Visor del PDF principal de un documento de una serie del Anexo 03-B, con
 * acceso a su árbol de seguimiento en el SGD.
 */
export function VisorPdfSgd({ acervoId, documento, onClose }: VisorPdfSgdProps) {
  const [seguimiento, setSeguimiento] = useState(false)

  return (
    <>
      <VisorPdf
        titulo={`Documento ${documento.numero_documento ?? documento.emi}`}
        subtitulo={documento.asunto}
        nombreArchivo={`SGD-${documento.emi}.pdf`}
        clave={`${acervoId}-${documento.emi}`}
        obtenerPdf={(signal) => acervoService.pdfDocumentoSgd(acervoId, documento.emi, signal)}
        escapeActivo={!seguimiento}
        onClose={onClose}
        acciones={
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setSeguimiento(true)}>
            <GitBranch className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Hacer seguimiento</span>
            <span className="sr-only sm:hidden">Hacer seguimiento</span>
          </Button>
        }
      />
      {seguimiento && (
        <SeguimientoSgdModal
          acervoId={acervoId}
          documento={documento}
          onClose={() => setSeguimiento(false)}
        />
      )}
    </>
  )
}
