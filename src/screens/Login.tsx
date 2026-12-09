import { useState } from "react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Users, User, ArrowLeft, ChevronRight } from "lucide-react";
import { GameRunLogo } from "@/components/GameRunLogo";
import { ageText, birthYearForAge, childAgeChoices } from "@/lib/movement-formula";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";
import { signInErrorMessage } from "@/lib/auth-errors";
import { supabase } from "@/integrations/supabase/client";

type UserType = 'parent' | 'child' | null;
type AuthMode = 'signup' | 'signin';

export default function Login() {
  const [userType, setUserType] = useState<UserType>(null);
  const [showForm, setShowForm] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  // A child's age (this calendar year): every age has its own movement formula.
  const [age, setAge] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  
  const { signUp, signIn } = useAuth();

  const handleSelectType = (type: UserType) => {
    setUserType(type);
    setShowForm(true);
  };

  const handleBack = () => {
    if (showForm && authMode === 'signup') {
      setShowForm(false);
      setUserType(null);
    } else if (authMode === 'signin') {
      setAuthMode('signup');
      setShowForm(false);
      setUserType(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      if (authMode === 'signin') {
        const { error } = await signIn(email.trim(), password);
        if (error) {
          // Say why (wrong password, unconfirmed email, no internet); the details also go to the log.
          console.error("Inloggningen misslyckades:", error);
          toast.error(signInErrorMessage(error));
          setIsLoading(false);
        } else {
          setIsLoading(false);
          toast.success('Välkommen tillbaka till GameRun!');
          // Redirect handled by AuthRedirect in App.tsx
        }
      } else {
        const role = userType ?? "child";
        const childAge = role === "child" ? Number(age) : null;
        if (childAge !== null && !childAge) {
          setIsLoading(false);
          toast.error('Välj din ålder.');
          return;
        }
        const { error, needsConfirmation } = await signUp(email, password, displayName, role, childAge === null ? null : birthYearForAge(childAge));
        setIsLoading(false);
        if (error) {
          toast.error("Kunde inte slutföra begäran. Kontrollera uppgifterna och försök igen.");
        } else if (needsConfirmation) {
          toast.success('Kontot är skapat! Bekräfta via e-post och logga sedan in.');
          setAuthMode('signin');
        } else {
          toast.success('Kontot är skapat!');
        }
      }
    } catch {
      setIsLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!email) {
      toast.error('Ange din e-postadress först.');
      return;
    }
    const origin = window.location.origin.startsWith('http')
      ? window.location.origin
      : 'https://second-life-project-archive.lovable.app';
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${origin}/reset-password`,
    });
    if (error) toast.error("Kunde inte slutföra begäran. Kontrollera uppgifterna och försök igen.");
    else toast.success('Kontrollera din e-post för en länk för att återställa lösenordet.');
  };

  const handleSwitchToSignIn = () => {
    setAuthMode('signin');
    setShowForm(true);
  };

  const handleSwitchToSignUp = () => {
    setAuthMode('signup');
    setShowForm(false);
    setUserType(null);
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-background px-6 py-10 safe-top">

      <div className="relative z-10 w-full max-w-md">
        {/* Logo: big on the first screen, a small row above the forms */}
        {showForm ? (
          <>
          <button type="button" onClick={handleBack} className="-ml-1.5 mb-3 flex min-h-11 items-center gap-0.5 px-1.5 font-semibold text-primary">
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            Tillbaka
          </button>
          <div className="mb-6 flex items-center gap-3">
            <GameRunLogo label={null} className="h-11 w-11" />
            <p className="font-display text-[22px] font-bold tracking-tight text-foreground">
              Game<span className="text-progress">Run</span>
            </p>
          </div>
          </>
        ) : (
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-center mb-8"
        >
          <GameRunLogo label={null} className="mx-auto mb-4 h-20 w-20 drop-shadow-[0_10px_18px_rgba(11,31,58,0.25)]" />
          <h1 className="font-display text-[32px] font-bold tracking-tight text-foreground">
            Game<span className="text-progress">Run</span>
          </h1>
          <p className="text-muted-foreground mt-1.5">Rör dig mer, spela mer</p>
        </motion.div>
        )}


        {/* Select User Type - only show for signup */}
        {!showForm && authMode === 'signup' && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-4"
          >
            <h2 className="text-center text-xl font-semibold text-foreground mb-5">
              Vem är du?
            </h2>
            
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => handleSelectType('parent')}
              className="card-metal flex w-full items-center gap-4 rounded-[22px] p-[18px] text-left"
            >
              <div className="icon-tile flex h-14 w-14 shrink-0 items-center justify-center rounded-[18px]">
                <Users className="h-7 w-7" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="font-display font-bold text-lg text-foreground">Jag är förälder</h3>
                <p className="text-sm text-muted-foreground">Hantera dina barns skärmtid</p>
              </div>
              <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </motion.button>

            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => handleSelectType('child')}
              className="card-metal flex w-full items-center gap-4 rounded-[22px] p-[18px] text-left"
            >
              <div className="icon-tile flex h-14 w-14 shrink-0 items-center justify-center rounded-[18px]">
                <User className="h-7 w-7" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="font-display font-bold text-lg text-foreground">Jag är barn</h3>
                <p className="text-sm text-muted-foreground">Följ din aktivitet och tjäna skärmtid</p>
              </div>
              <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </motion.button>

            <p className="text-center text-sm text-muted-foreground mt-6">
              Har du redan ett konto?{' '}
              <button 
                onClick={handleSwitchToSignIn}
                className="font-semibold text-primary hover:underline"
              >
                Logga in
              </button>
            </p>
          </motion.div>
        )}

        {/* Sign In Form */}
        {showForm && authMode === 'signin' && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className=""
          >
            <h2 className="font-display text-[30px] font-bold leading-tight tracking-tight text-foreground">
              Välkommen tillbaka
            </h2>
            <p className="mt-1.5 mb-6 text-muted-foreground">Logga in med e-post och lösenord.</p>
            
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email">E-post</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="din@epost.se"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="h-[52px] rounded-[14px] border-border bg-muted text-base"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="password">Lösenord</Label>
                <Input
                  id="password"
                  type="password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="h-[52px] rounded-[14px] border-border bg-muted text-base"
                />
              </div>

              <Button
                type="submit"
                className="mt-2 h-14 w-full rounded-2xl text-[17px]"
                size="lg"
                disabled={isLoading}
              >
                {isLoading ? 'Loggar in…' : 'Logga in'}
              </Button>
              <button
                type="button"
                onClick={handleForgotPassword}
                className="w-full text-center text-sm text-primary hover:underline"
              >
                Glömt lösenordet?
              </button>
            </form>

            <p className="text-center text-sm text-muted-foreground mt-6">
              Har du inget konto?{' '}
              <button 
                onClick={handleSwitchToSignUp}
                className="font-semibold text-primary hover:underline"
              >
                Skapa konto
              </button>
            </p>
          </motion.div>
        )}

        {/* Signup Form */}
        {showForm && authMode === 'signup' && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className=""
          >
            <h2 className="font-display text-[30px] font-bold leading-tight tracking-tight text-foreground">
              Skapa ditt konto
            </h2>
            <p className="mt-1.5 mb-6 text-muted-foreground">
              {(userType ?? 'child') === 'child' ? 'Som barn tjänar du skärmtid när du rör dig.' : 'Som förälder sätter du ramarna för ditt barns skärmtid.'}
            </p>
            
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="displayName">Namn</Label>
                <Input
                  id="displayName"
                  type="text"
                  placeholder="Ditt namn"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  required
                  className="h-[52px] rounded-[14px] border-border bg-muted text-base"
                />
              </div>

              {(userType ?? 'child') === 'child' && (
                <div className="space-y-2">
                  <Label htmlFor="age">Ålder</Label>
                  <select
                    id="age"
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    required
                    aria-describedby="age-hint"
                    className="flex h-[52px] w-full rounded-[14px] border border-border bg-muted px-4 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 md:text-sm"
                  >
                    <option value="" disabled>Välj ålder</option>
                    {childAgeChoices().map((choice) => (
                      <option key={choice} value={choice}>{ageText(choice)}</option>
                    ))}
                  </select>
                  <p id="age-hint" className="text-xs text-muted-foreground">
                    Rörelse ger skärmtid efter din ålder. En förälder kan ändra den senare.
                  </p>
                </div>
              )}
              
              <div className="space-y-2">
                <Label htmlFor="email">E-post</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="din@epost.se"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="h-[52px] rounded-[14px] border-border bg-muted text-base"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="password">Lösenord</Label>
                <Input
                  id="password"
                  type="password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={6}
                  className="h-[52px] rounded-[14px] border-border bg-muted text-base"
                />
              </div>

              <Button
                type="submit"
                className="mt-2 h-14 w-full rounded-2xl text-[17px]"
                size="lg"
                disabled={isLoading}
              >
                {isLoading ? 'Skapar konto…' : 'Skapa konto'}
              </Button>
            </form>

            <p className="text-center text-sm text-muted-foreground mt-6">
              Har du redan ett konto?{' '}
              <button 
                onClick={handleSwitchToSignIn}
                className="font-semibold text-primary hover:underline"
              >
                Logga in
              </button>
            </p>
          </motion.div>
        )}
      </div>
    </div>
  );
}
