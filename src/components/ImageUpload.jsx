import { useEffect, useMemo, useState } from 'react';
import { ImagePlus, Upload } from 'lucide-react';
import { validateImageFile } from '../lib/cloudinary';

export function ImageUpload({ file, previewUrl, onFileChange, progress = 0, disabled }) {
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState('');
  const localPreview = useMemo(() => (file ? URL.createObjectURL(file) : ''), [file]);

  useEffect(() => {
    return () => {
      if (localPreview) URL.revokeObjectURL(localPreview);
    };
  }, [localPreview]);

  function handleFile(nextFile) {
    if(disabled)return;
    const message = validateImageFile(nextFile);
    setError(message || '');
    if (!message) onFileChange(nextFile);
  }

  const shownPreview = localPreview || previewUrl;

  return (
    <div className="image-upload">
      <div
        className={`dropzone ${dragOver ? 'is-over' : ''}`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragOver(false);
          const nextFile = event.dataTransfer.files?.[0];
          if (nextFile) handleFile(nextFile);
        }}
      >
        {shownPreview ? (
          <img src={shownPreview} alt="Book cover preview" className="cover-preview" />
        ) : (
          <div className="dropzone-empty">
            <ImagePlus size={28} />
            <strong>Drop a cover image here</strong>
            <span>JPG, PNG, or WEBP · max 25 MB</span>
          </div>
        )}
        <label className="btn btn-ghost file-btn">
          <Upload size={16} />
          {shownPreview ? 'Replace image' : 'Choose file'}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={disabled}
            onChange={(event) => {
              const nextFile = event.target.files?.[0];
              if (nextFile) handleFile(nextFile);
            }}
          />
        </label>
        <label className="btn btn-ghost file-btn">Take photo with camera
          <input type="file" accept="image/*" capture="environment" disabled={disabled} onChange={event=>{const next=event.target.files?.[0];if(next)handleFile(next);}}/>
        </label>
      </div>
      {progress > 0 && progress < 100 && (
        <div className="progress">
          <div className="progress-bar" style={{ width: `${progress}%` }} />
          <span>Uploading {progress}%</span>
        </div>
      )}
      {error && <p className="field-error">{error}</p>}
    </div>
  );
}
