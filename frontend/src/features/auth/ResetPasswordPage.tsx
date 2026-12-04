import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PasswordInput } from '@/components/ui/password-input';
import InputContainer from '@/components/ui/InputContainer';
import { AuthAPI } from '@/api/routes/AuthAPI';
import { useAuth } from '@/context/AuthContext';
import { resetPasswordSchema } from '@/schemas/auth';
import { extractErrorMessage } from '@/utils/error';
import { ColdStartToast } from '@/components/ui/cold-start-toast';
import { useDelayedFlag } from '@/hooks/useDelayedFlag';
import { AlertCircle, CheckCircle2, CheckSquare, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

type FormData = import('zod').infer<typeof resetPasswordSchema>;

const ResetPasswordPage = () => {
  const [searchParams] = useSearchParams();
  const { logout } = useAuth();
  const token = searchParams.get('token') ?? '';

  const [tokenState, setTokenState] = useState<'verifying' | 'valid' | 'invalid' | 'success'>(
    () => (token ? 'verifying' : 'invalid'),
  );
  const [targetEmail, setTargetEmail] = useState('');
  const [tokenError, setTokenError] = useState(() =>
    token ? '' : 'Missing password reset token.',
  );
  const [submitError, setSubmitError] = useState('');

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: '', confirmPassword: '' },
  });

  const showColdStart = useDelayedFlag(tokenState === 'verifying' || isSubmitting);

  useEffect(() => {
    if (!token) return;

    let cancelled = false;
    const verify = async () => {
      try {
        const res = await AuthAPI.verifyPasswordResetToken(token);
        if (cancelled) return;
        setTargetEmail(res.email);
        setTokenState('valid');
      } catch (err) {
        if (cancelled) return;
        setTokenState('invalid');
        setTokenError(
          extractErrorMessage(err, 'Password reset link is invalid, superseded, or expired.'),
        );
      }
    };

    void verify();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const onSubmit = async (data: FormData) => {
    setSubmitError('');
    try {
      await AuthAPI.resetPassword({ token, password: data.password });
      await logout();
      setTokenState('success');
      toast.success('Password updated! You can now sign in with your new password.');
    } catch (err) {
      setSubmitError(
        extractErrorMessage(err, 'Failed to reset password. Please request a new link.'),
      );
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center space-y-1 pb-4">
          <div className="flex justify-center mb-2">
            <CheckSquare className="h-8 w-8" />
          </div>
          <CardTitle className="text-2xl">Reset Password</CardTitle>
          <CardDescription>
            {tokenState === 'valid' && targetEmail
              ? `Choose a new password for ${targetEmail}`
              : 'TaskSetter Account Security'}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {tokenState === 'verifying' && (
            <div className="flex flex-col items-center gap-3 py-6">
              <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
              <p className="text-sm text-muted-foreground">Validating reset link…</p>
            </div>
          )}

          {tokenState === 'invalid' && (
            <div className="text-center space-y-4 py-2">
              <AlertCircle className="h-10 w-10 text-destructive mx-auto" />
              <p className="text-sm text-destructive">{tokenError}</p>
              <div className="space-y-2">
                <Button className="w-full" render={<Link to="/forgot-password" />}>
                  Request a New Reset Link
                </Button>
                <Button variant="outline" className="w-full" render={<Link to="/login" />}>
                  Back to Sign In
                </Button>
              </div>
            </div>
          )}

          {tokenState === 'success' && (
            <div className="text-center space-y-4 py-2">
              <CheckCircle2 className="h-10 w-10 text-green-600 mx-auto" />
              <div className="space-y-1">
                <p className="font-medium">Password updated!</p>
                <p className="text-sm text-muted-foreground">
                  All previous sessions have been signed out. You can now sign in with your new
                  password.
                </p>
              </div>
              <Button className="w-full" render={<Link to="/login" />}>
                Sign In to TaskSetter
              </Button>
            </div>
          )}

          {tokenState === 'valid' && (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
              <Controller
                control={control}
                name="password"
                render={({ field }) => (
                  <InputContainer title="New Password" error={errors.password?.message}>
                    <PasswordInput
                      {...field}
                      id="new-password"
                      autoComplete="new-password"
                    />
                  </InputContainer>
                )}
              />

              <Controller
                control={control}
                name="confirmPassword"
                render={({ field }) => (
                  <InputContainer title="Confirm Password" error={errors.confirmPassword?.message}>
                    <PasswordInput
                      {...field}
                      id="confirm-password"
                      autoComplete="new-password"
                    />
                  </InputContainer>
                )}
              />

              {submitError && (
                <p className="text-sm text-destructive text-center">{submitError}</p>
              )}

              <Button type="submit" className="w-full" disabled={isSubmitting}>
                {isSubmitting ? 'Updating password…' : 'Reset Password'}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
      <ColdStartToast visible={showColdStart} />
    </div>
  );
};

export default ResetPasswordPage;

