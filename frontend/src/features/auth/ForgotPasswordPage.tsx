import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import InputContainer from '@/components/ui/InputContainer';
import { AuthAPI } from '@/api/routes/AuthAPI';
import { forgotPasswordSchema } from '@/schemas/auth';
import { extractErrorMessage } from '@/utils/error';
import { ColdStartToast } from '@/components/ui/cold-start-toast';
import { useDelayedFlag } from '@/hooks/useDelayedFlag';
import { ArrowLeft, CheckSquare, MailCheck } from 'lucide-react';

type FormData = import('zod').infer<typeof forgotPasswordSchema>;

const RESEND_COOLDOWN_SECONDS = 60;

const ForgotPasswordPage = () => {
  const [submittedEmail, setSubmittedEmail] = useState('');
  const [serverError, setServerError] = useState('');
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [resending, setResending] = useState(false);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });

  const showColdStart = useDelayedFlag(isSubmitting || resending);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setTimeout(() => {
      setCooldownSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [cooldownSeconds]);

  const sendRequest = async (email: string) => {
    await AuthAPI.forgotPassword({ email });
    setSubmittedEmail(email.trim().toLowerCase());
    setCooldownSeconds(RESEND_COOLDOWN_SECONDS);
  };

  const onSubmit = async (data: FormData) => {
    setServerError('');
    try {
      await sendRequest(data.email);
    } catch (err) {
      setServerError(extractErrorMessage(err, 'Failed to request password reset'));
    }
  };

  const handleResend = async () => {
    if (!submittedEmail || cooldownSeconds > 0) return;
    setResending(true);
    setServerError('');
    try {
      await sendRequest(submittedEmail);
    } catch (err) {
      setServerError(extractErrorMessage(err, 'Failed to resend reset link'));
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center space-y-1 pb-4">
          <div className="flex justify-center mb-2">
            {submittedEmail ? (
              <div className="h-11 w-11 rounded-full bg-primary/10 flex items-center justify-center">
                <MailCheck className="h-5 w-5 text-primary" />
              </div>
            ) : (
              <CheckSquare className="h-8 w-8" />
            )}
          </div>
          <CardTitle className="text-2xl">
            {submittedEmail ? 'Check your email' : 'Forgot password'}
          </CardTitle>
          <CardDescription>
            {submittedEmail
              ? `If an account exists for ${submittedEmail}, we sent a password reset link.`
              : 'Enter your account email and we will send you a reset link'}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {submittedEmail ? (
            <>
              <div className="rounded-lg border bg-muted/30 p-3.5 text-xs text-muted-foreground space-y-1.5">
                <p>The link expires in 30 minutes for your security.</p>
                <p>
                  Don&apos;t see the email? Please check your <strong>spam or junk folder</strong> as
                  well.
                </p>
              </div>

              <Button
                type="button"
                variant="outline"
                className="w-full"
                disabled={resending || cooldownSeconds > 0}
                onClick={() => void handleResend()}
              >
                {resending
                  ? 'Sending…'
                  : cooldownSeconds > 0
                    ? `Resend link in ${cooldownSeconds}s`
                    : 'Resend reset link'}
              </Button>
            </>
          ) : (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
              <Controller
                control={control}
                name="email"
                render={({ field }) => (
                  <InputContainer title="Email" error={errors.email?.message}>
                    <Input
                      {...field}
                      id="forgot-email"
                      type="email"
                      placeholder="you@example.com"
                      autoComplete="email"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                    />
                  </InputContainer>
                )}
              />

              <Button type="submit" className="w-full" disabled={isSubmitting}>
                {isSubmitting ? 'Sending reset link…' : 'Send Reset Link'}
              </Button>
            </form>
          )}

          {serverError && <p className="text-sm text-destructive text-center">{serverError}</p>}

          <div className="text-center pt-1">
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground underline underline-offset-2"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Sign In
            </Link>
          </div>
        </CardContent>
      </Card>
      <ColdStartToast visible={showColdStart} />
    </div>
  );
};

export default ForgotPasswordPage;
