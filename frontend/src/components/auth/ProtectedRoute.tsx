import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { ColdStartToast } from '@/components/ui/cold-start-toast';
import { DeveloperFooter } from '@/components/layout/DeveloperFooter';
import { useDelayedFlag } from '@/hooks/useDelayedFlag';

const ProtectedRoute = () => {
  const { user, isAuthenticated, isLoading } = useAuth();
  const showColdStart = useDelayedFlag(isLoading);

  if (isLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-background p-4">
        <div className="flex flex-col items-center gap-4">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          <p className="text-sm text-muted-foreground animate-pulse">Verifying session...</p>
        </div>
        <DeveloperFooter />
        <ColdStartToast visible={showColdStart} />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (!user?.email_verified) {
    return <Navigate to="/verify-email" replace />;
  }

  return <Outlet />;
};

export default ProtectedRoute;
