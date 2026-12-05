// @ts-nocheck -- imported code written for a looser TypeScript config
import { useState } from "react";
import { GameRunLogo } from "@/components/GameRunLogo";
import { motion, AnimatePresence } from "framer-motion";
import { Button } from "@/components/ui/button";
import { 
  Activity, 
  Smartphone, 
  Target, 
  Footprints, 
  Users, 
  ArrowRight, 
  CheckCircle2,
  Sparkles
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { useNavigate } from "@/lib/router-compat";
import { toast } from "sonner";

interface OnboardingStep {
  icon: React.ReactNode;
  title: string;
  description: string;
  color: string;
}

const parentSteps: OnboardingStep[] = [
  {
    icon: <Users className="w-8 h-8" />,
    title: "Välkommen som förälder!",
    description: "GameRun omvandlar fysisk aktivitet till skärmtid.",
    color: "gradient-hero"
  },
  {
    icon: <Target className="w-8 h-8" />,
    title: "Steg och skärmtid",
    description: "Steg och sträcka ger skärmtid. Äldre barn behöver fler steg, och du kan anpassa det för varje barn.",
    color: "gradient-activity"
  },
  {
    icon: <Smartphone className="w-8 h-8" />,
    title: "Följ utvecklingen",
    description: "Se barnens sparade aktivitet och skärmtid. Du kan också ge extra tid.",
    color: "gradient-reward"
  }
];

const childSteps: OnboardingStep[] = [
  {
    icon: <Sparkles className="w-8 h-8" />,
    title: "Välkommen till GameRun!",
    description: "Dina steg under pass omvandlas till skärmtid.",
    color: "gradient-activity"
  },
  {
    icon: <Footprints className="w-8 h-8" />,
    title: "Starta ett pass",
    description: "Gå eller spring under ett pass. Steg och distans hämtas från telefonen.",
    color: "gradient-hero"
  },
  {
    icon: <Activity className="w-8 h-8" />,
    title: "Tjäna skärmtid",
    description: "Steg och sträcka ger skärmtid. Sträckan mäts med GPS. När passet avslutas sparas tiden.",
    color: "gradient-reward"
  }
];

export default function Onboarding() {
  const { profile, refreshProfile } = useAuth();
  const navigate = useNavigate();
  const [currentStep, setCurrentStep] = useState(0);
  const [isCompleting, setIsCompleting] = useState(false);

  const steps = profile?.role === 'parent' ? parentSteps : childSteps;
  const isLastStep = currentStep === steps.length - 1;

  const handleNext = () => {
    if (isLastStep) {
      handleComplete();
    } else {
      setCurrentStep(prev => prev + 1);
    }
  };

  const handleComplete = async () => {
    if (!profile) return;
    
    setIsCompleting(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ onboarding_complete: true })
        .eq('id', profile.id);

      if (error) throw error;
      
      await refreshProfile();
      toast.success("Allt är klart!");
      navigate(profile.role === 'parent' ? '/parent' : '/child');
    } catch (error) {
      toast.error("Något gick fel. Försök igen.");
    } finally {
      setIsCompleting(false);
    }
  };

  const currentStepData = steps[currentStep];

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center p-6 relative overflow-hidden">
      {/* Background orbs */}
      <motion.div
        className="absolute top-20 left-10 hidden dark:block w-72 h-72 rounded-full gradient-activity opacity-20 blur-3xl"
        animate={{ x: [0, 50, 0], y: [0, 30, 0] }}
        transition={{ duration: 8, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.div
        className="absolute bottom-20 right-10 hidden dark:block w-96 h-96 rounded-full gradient-reward opacity-20 blur-3xl"
        animate={{ x: [0, -40, 0], y: [0, -20, 0] }}
        transition={{ duration: 10, repeat: Infinity, ease: "easeInOut" }}
      />

      <div className="relative z-10 w-full max-w-md">
        <GameRunLogo className="mx-auto mb-6 h-14 w-14" />

        {/* Progress dots */}
        <div className="flex justify-center gap-2 mb-8">
          {steps.map((_, index) => (
            <motion.div
              key={index}
              className={`h-2 rounded-full transition-all duration-300 ${
                index === currentStep 
                  ? 'w-8 bg-primary' 
                  : index < currentStep 
                    ? 'w-2 bg-primary/60' 
                    : 'w-2 bg-muted'
              }`}
              initial={false}
              animate={{ scale: index === currentStep ? 1.1 : 1 }}
            />
          ))}
        </div>

        {/* Step content */}
        <AnimatePresence mode="wait">
          <motion.div
            key={currentStep}
            initial={{ opacity: 0, x: 50 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -50 }}
            transition={{ duration: 0.3 }}
            className="bg-card rounded-3xl p-8 shadow-card border border-border/50 text-center"
          >
            {/* Icon */}
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.2, type: "spring", stiffness: 200 }}
              className={`w-20 h-20 rounded-2xl ${currentStepData.color} flex items-center justify-center mx-auto mb-6 text-primary-foreground`}
            >
              {currentStepData.icon}
            </motion.div>

            {/* Title */}
            <motion.h1
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
              className="font-display text-2xl font-bold text-foreground mb-4"
            >
              {currentStepData.title}
            </motion.h1>

            {/* Description */}
            <motion.p
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.4 }}
              className="text-muted-foreground leading-relaxed mb-8"
            >
              {currentStepData.description}
            </motion.p>

            {/* Action button */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5 }}
            >
              <Button
                onClick={handleNext}
                size="lg"
                className="w-full gap-2"
                disabled={isCompleting}
              >
                {isCompleting ? (
                  "Förbereder…"
                ) : isLastStep ? (
                  <>
                    <CheckCircle2 className="w-5 h-5" />
                    Kom igång
                  </>
                ) : (
                  <>
                    Nästa
                    <ArrowRight className="w-5 h-5" />
                  </>
                )}
              </Button>
            </motion.div>
          </motion.div>
        </AnimatePresence>

        {/* Skip button */}
        {!isLastStep && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.6 }}
            className="mt-4 text-center"
          >
            <button
              onClick={handleComplete}
              className="text-sm text-muted-foreground hover:text-foreground transition-colors"
              disabled={isCompleting}
            >
              Hoppa över introduktionen
            </button>
          </motion.div>
        )}
      </div>
    </div>
  );
}
