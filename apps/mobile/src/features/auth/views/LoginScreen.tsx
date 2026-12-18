import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Controller } from 'react-hook-form';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BrandLockup } from '@/components/brand-lockup';
import { colors, radius, space, statusColors } from '@/core/theme/tokens';
import { useLoginViewModel } from '@/features/auth/viewModels/useLoginViewModel';

export function LoginScreen() {
  const viewModel = useLoginViewModel();

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.brand}>
            <BrandLockup />
          </View>
          <Text style={styles.subtitle}>
            Entre para gerenciar suas despesas.
          </Text>

          <View style={styles.field}>
            <Text style={styles.label}>E-mail</Text>
            <Controller
              control={viewModel.control}
              name="email"
              render={({ field: { onBlur, onChange, value } }) => (
                <TextInput
                  testID="login-email"
                  style={styles.input}
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  autoCapitalize="none"
                  autoComplete="email"
                  keyboardType="email-address"
                  textContentType="emailAddress"
                  placeholderTextColor={colors.graphite}
                  editable={!viewModel.isSubmitting}
                />
              )}
            />
            {viewModel.errors.email ? (
              <Text style={styles.fieldError}>
                {viewModel.errors.email.message}
              </Text>
            ) : null}
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Senha</Text>
            <Controller
              control={viewModel.control}
              name="password"
              render={({ field: { onBlur, onChange, value } }) => (
                <TextInput
                  testID="login-password"
                  style={styles.input}
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  autoComplete="password"
                  textContentType="password"
                  secureTextEntry
                  placeholderTextColor={colors.graphite}
                  editable={!viewModel.isSubmitting}
                />
              )}
            />
            {viewModel.errors.password ? (
              <Text style={styles.fieldError}>
                {viewModel.errors.password.message}
              </Text>
            ) : null}
          </View>

          {viewModel.error ? (
            <Text testID="login-error" style={styles.error}>
              {viewModel.error}
            </Text>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: viewModel.isSubmitting }}
            disabled={viewModel.isSubmitting}
            onPress={() => void viewModel.submit()}
            style={({ pressed }) => [
              styles.button,
              styles.primaryButton,
              pressed && !viewModel.isSubmitting && styles.buttonPressed,
              viewModel.isSubmitting && styles.buttonDisabled,
            ]}
          >
            <Text style={styles.primaryButtonText}>
              {viewModel.isSubmitting ? 'Entrando...' : 'Entrar'}
            </Text>
          </Pressable>
          {viewModel.demoEnabled ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: viewModel.isSubmitting }}
              disabled={viewModel.isSubmitting}
              onPress={() => void viewModel.loginAsDemoEmployee()}
              style={({ pressed }) => [
                styles.button,
                styles.demoButton,
                pressed && !viewModel.isSubmitting && styles.demoButtonPressed,
                viewModel.isSubmitting && styles.buttonDisabled,
              ]}
            >
              <Text style={styles.demoButtonText}>
                Entrar como Colaborador (Ana — JrSistemas)
              </Text>
            </Pressable>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: { flex: 1, backgroundColor: colors.mist },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    gap: space.lg,
    padding: space.xxl,
  },
  brand: { alignItems: 'center' },
  subtitle: { fontSize: 15, color: colors.graphite, textAlign: 'center' },
  field: { gap: space.sm },
  label: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  input: {
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.control,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    fontSize: 16,
    color: colors.ink,
  },
  fieldError: { color: statusColors.rejected.fg, fontSize: 12 },
  error: {
    backgroundColor: statusColors.rejected.bg,
    borderRadius: radius.control,
    color: statusColors.rejected.fg,
    fontSize: 12,
    padding: space.md,
    textAlign: 'center',
  },
  button: {
    alignItems: 'center',
    borderRadius: radius.control,
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  primaryButton: { backgroundColor: colors.approval },
  buttonPressed: { backgroundColor: colors.approvalDark },
  primaryButtonText: { color: colors.paper, fontSize: 16, fontWeight: '700' },
  demoButton: {
    backgroundColor: 'transparent',
    borderColor: colors.approval,
    borderWidth: 1,
  },
  demoButtonPressed: { backgroundColor: colors.mint },
  demoButtonText: {
    color: colors.approvalDark,
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
  },
  buttonDisabled: { opacity: 0.6 },
});
