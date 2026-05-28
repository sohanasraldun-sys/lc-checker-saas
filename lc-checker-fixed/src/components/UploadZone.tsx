import { useState } from 'react';
import { Upload, AlertCircle } from 'lucide-react';

interface UploadZoneProps {
  onFileSelect: (file: File) => void;
  isLoading?: boolean;
}

export function UploadZone({ onFileSelect, isLoading = false }: UploadZoneProps) {
  const [isDragActive, setIsDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setIsDragActive(true);
    } else if (e.type === 'dragleave') {
      setIsDragActive(false);
    }
  };

  const validateFile = (file: File): boolean => {
    const maxSize = 50 * 1024 * 1024;
    const allowedTypes = [
      'application/pdf',
      'text/plain',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ];

    if (file.size > maxSize) {
      setError('File size must be less than 50MB');
      return false;
    }

    if (!allowedTypes.includes(file.type) && !file.name.endsWith('.docx')) {
      setError('Only PDF, DOCX and TXT files are supported');
      return false;
    }

    setError(null);
    return true;
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(false);
    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      Array.from(files).forEach(file => {
        if (validateFile(file)) onFileSelect(file);
      });
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      Array.from(files).forEach(file => {
        if (validateFile(file)) onFileSelect(file);
      });
    }
    e.target.value = '';
  };

  return (
    <div
      onDragEnter={handleDrag}
      onDragLeave={handleDrag}
      onDragOver={handleDrag}
      onDrop={handleDrop}
      className={`relative rounded-xl border-2 border-dashed transition-all duration-200 ${
        isDragActive
          ? 'border-blue-500 bg-blue-50 scale-[1.01]'
          : 'border-gray-300 bg-gray-50 hover:border-blue-400 hover:bg-blue-50/40'
      } ${isLoading ? 'opacity-60 pointer-events-none' : 'cursor-pointer'}`}
    >
      <input
        type="file"
        onChange={handleChange}
        accept=".pdf,.docx,.txt"
        multiple
        disabled={isLoading}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
      />

      <div className="flex flex-col items-center justify-center p-10">
        <div className={`w-14 h-14 rounded-full flex items-center justify-center mb-4 transition-colors ${
          isDragActive ? 'bg-blue-100' : 'bg-gray-100'
        }`}>
          <Upload className={`w-7 h-7 transition-colors ${isDragActive ? 'text-blue-600' : 'text-gray-400'}`} />
        </div>
        <p className="text-base font-semibold text-gray-700 mb-1">
          {isLoading ? 'Processing...' : isDragActive ? 'Drop files here' : 'Drop files here or click to upload'}
        </p>
        <p className="text-sm text-gray-500">PDF, DOCX and TXT files supported (up to 50MB each)</p>
        <p className="text-xs text-gray-400 mt-1">You can upload multiple files at once</p>
      </div>

      {error && (
        <div className="absolute bottom-0 left-0 right-0 bg-red-50 border-t border-red-200 rounded-b-xl p-3 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
          <p className="text-sm text-red-700">{error}</p>
        </div>
      )}
    </div>
  );
}
