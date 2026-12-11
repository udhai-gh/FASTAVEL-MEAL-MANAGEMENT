import React from 'react';
import { User } from 'lucide-react';

interface MealQRCodeProps {
  qrImage: string;
  mealLabel: string;
  photoUrl?: string | null;
  studentName?: string;
}

/**
 * Renders the high-error-correction meal QR code on a high-contrast white quiet zone
 * with a small, circular student profile photo (or default icon) centered on top.
 */
export const MealQRCode: React.FC<MealQRCodeProps> = ({
  qrImage,
  mealLabel,
  photoUrl,
  studentName,
}) => {
  return (
    <div className="p-4 rounded-3xl bg-white border-2 border-[#263442] shadow-lg inline-block">
      <div className="relative w-56 h-56 mx-auto">
        <img
          src={qrImage}
          alt={`${mealLabel} QR Code`}
          className="w-full h-full rounded-xl block"
        />
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-12 h-12 rounded-full bg-white p-1 shadow-md border border-slate-200 flex items-center justify-center overflow-hidden">
            {photoUrl ? (
              <img
                src={photoUrl}
                alt={studentName || 'Student'}
                className="w-full h-full rounded-full object-cover"
              />
            ) : (
              <div className="w-full h-full rounded-full bg-emerald-500/15 text-[#10B981] flex items-center justify-center">
                <User className="w-5 h-5" />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
