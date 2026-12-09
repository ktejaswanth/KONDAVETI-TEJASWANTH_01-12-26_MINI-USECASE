import * as React from "react";
import { AlertCircle, Inbox, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export function LoadingState({ label = "Loading kitchen intelligence..." }: { label?: string }) {
  return (
    <Card>
      <CardContent className="flex flex-col items-center justify-center gap-3 py-14 text-center">
        <Loader2 className="h-6 w-6 animate-spin text-[#2ecc71]" />
        <p className="text-sm text-slate-300">{label}</p>
      </CardContent>
    </Card>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon: Icon = Inbox,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
}) {
  return (
    <Card>
      <CardContent className="flex flex-col items-center justify-center gap-3 py-14 text-center">
        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#2ecc71]/15 text-[#2ecc71] border border-[#2ecc71]/25">
          <Icon className="h-5 w-5" />
        </div>
        <div className="max-w-md space-y-1">
          <h3 className="text-sm font-semibold text-white">{title}</h3>
          <p className="text-xs text-slate-400">{description}</p>
        </div>
        {action ? <div className="pt-1">{action}</div> : null}
      </CardContent>
    </Card>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <Card className="border-red-500/30 bg-red-950/30">
      <CardContent className="flex flex-col items-center justify-center gap-3 py-10 text-center">
        <AlertCircle className="h-6 w-6 text-red-400" />
        <div className="max-w-lg space-y-1">
          <h3 className="text-sm font-semibold text-red-200">Unable to load data</h3>
          <p className="text-xs text-red-300/90">{message}</p>
        </div>
        {onRetry ? (
          <Button variant="outline" size="sm" onClick={onRetry}>
            <RefreshCw className="h-3.5 w-3.5" />
            Try again
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
