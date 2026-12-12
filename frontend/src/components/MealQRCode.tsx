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
    <div className="p-4 rounded-xl bg-white border-2 border-[#2B3B32] shadow-lg inline-block">
      <div className="relative w-52 h-52 mx-auto">
        <img
          src={qrImage}
          alt={`${mealLabel} QR Code`}
          className="w-full h-full rounded-lg block"
        />
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-11 h-11 rounded-full bg-white p-0.5 shadow-md border border-[#E6E3DA] flex items-center justify-center overflow-hidden">
            {photoUrl ? (
              <img
                src={photoUrl}
                alt={studentName || 'Student'}
                className="w-full h-full rounded-full object-cover"
              />
            ) : (
              <div className="w-full h-full rounded-full bg-[#173D30] text-[#75E0B0] flex items-center justify-center">
                <User className="w-5 h-5" />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
