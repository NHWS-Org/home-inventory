import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import AppDialog from './AppDialog';
import { adminButton } from './adminStyles';

interface Props {
  name: string;
  path: string;
  onClose: () => void;
}

export default function InventoryQrDialog({ name, path, onClose }: Props) {
  const [dataUrl, setDataUrl] = useState('');
  const [error, setError] = useState('');
  const url = `${window.location.origin}${path}`;

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(url, { errorCorrectionLevel: 'H', margin: 2, width: 480 })
      .then((result) => active && setDataUrl(result))
      .catch(() => active && setError('Impossibile generare il QR code.'));
    return () => { active = false; };
  }, [url]);

  const print = () => {
    if (!dataUrl) return;
    const printWindow = window.open('', '_blank', 'width=600,height=700');
    if (!printWindow) {
      setError('Il browser ha bloccato la finestra di stampa. Consenti i popup e riprova.');
      return;
    }

    const heading = printWindow.document.createElement('h1');
    heading.textContent = name;
    const image = printWindow.document.createElement('img');
    image.src = dataUrl;
    image.alt = `QR code per ${name}`;
    image.style.width = '80mm';
    image.style.height = '80mm';
    const address = printWindow.document.createElement('p');
    address.textContent = url;
    address.style.fontFamily = 'monospace';
    address.style.overflowWrap = 'anywhere';
    printWindow.document.title = `QR code - ${name}`;
    printWindow.document.body.style.cssText = 'font-family: sans-serif; text-align: center; margin: 20mm;';
    printWindow.document.body.append(heading, image, address);
    image.onload = () => {
      printWindow.focus();
      printWindow.print();
    };
  };

  return (
    <AppDialog open onClose={onClose} title={`QR code: ${name}`}>
        <div className="text-center">
          <p className="mb-4 break-all text-xs text-gray-600 dark:text-gray-300">{url}</p>
          {error && <p role="alert" className="mb-3 text-sm text-red-600">{error}</p>}
          {dataUrl ? <img src={dataUrl} alt={`QR code per ${name}`} className="mx-auto mb-4 w-64" /> : <p>Generazione QR code…</p>}
          <div className="flex justify-center gap-2">
            <button type="button" onClick={onClose} className={adminButton.secondary}>Chiudi</button>
            <button type="button" onClick={print} disabled={!dataUrl} className={adminButton.primary}>Stampa</button>
          </div>
        </div>
    </AppDialog>
  );
}
