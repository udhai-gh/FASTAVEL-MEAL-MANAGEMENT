import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { studentService } from '../../services';
import { CheckCircle2, UtensilsCrossed } from 'lucide-react';

const StudentHistoryPage: React.FC = () => {
  const { data, isLoading } = useQuery({
    queryKey: ['student-dinner-history'],
    queryFn: () => studentService.getHistory().then((r) => r.data.data as Array<Record<string, string>>),
  });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Dinner History</h1>

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="animate-pulse bg-white rounded-2xl border border-slate-200 h-20" />
          ))}
        </div>
      ) : !data || data.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
          <UtensilsCrossed className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="text-slate-500 font-medium">No dinner history yet</p>
          <p className="text-slate-400 text-sm mt-1">Your meals will appear here after your first dinner.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {data.map((entry) => (
            <div key={entry.serving_id} className="bg-white rounded-2xl border border-slate-200 p-5 flex items-center gap-4">
              <div className="w-10 h-10 rounded-xl bg-green-50 flex items-center justify-center flex-shrink-0">
                <CheckCircle2 className="w-5 h-5 text-green-600" />
              </div>
              <div className="flex-1">
                <p className="font-semibold text-slate-800">
                  {entry.meal_type || 'Dinner'} –{' '}
                  {entry.dinner_date
                    ? new Date(entry.dinner_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
                    : 'N/A'}
                </p>
                <p className="text-slate-500 text-sm">
                  Served at {new Date(entry.served_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                </p>
              </div>
              <span className="text-xs px-2 py-1 rounded-full bg-green-50 text-green-700 font-medium border border-green-200">
                Received
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default StudentHistoryPage;
