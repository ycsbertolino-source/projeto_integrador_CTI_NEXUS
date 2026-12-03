package com.cti.provedor.service;

import com.cti.provedor.config.ApiException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/**
 * Freia quem tenta adivinhar senhas: depois de 5 senhas erradas para o mesmo e-mail,
 * o login desse e-mail fica bloqueado por 15 minutos (HTTP 429). Fica na memória do servidor.
 */
@Component
public class LimiteDeLogin {

    static final int MAX_FALHAS = 5;
    static final Duration BLOQUEIO = Duration.ofMinutes(15);
    private static final int MAX_EMAILS_GUARDADOS = 10_000;  // evita a memória crescer sem fim

    private record Tentativas(int falhas, Instant inicio) {}

    private final Map<String, Tentativas> tentativas = new ConcurrentHashMap<>();
    private final Clock relogio;

    public LimiteDeLogin() { this(Clock.systemUTC()); }

    LimiteDeLogin(Clock relogio) { this.relogio = relogio; }

    /** Lança 429 se o e-mail estiver bloqueado. */
    public void verificar(String email) {
        Tentativas t = tentativas.get(chave(email));
        if (t == null) return;
        if (expirou(t)) {
            tentativas.remove(chave(email));
            return;
        }
        if (t.falhas() >= MAX_FALHAS) {
            long segundos = Duration.between(relogio.instant(), t.inicio().plus(BLOQUEIO)).toSeconds();
            long minutos = Math.max(1, (segundos + 59) / 60);
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS,
                    "Muitas tentativas de login. Tente de novo em " + minutos + " minuto(s).");
        }
    }

    public void registrarFalha(String email) {
        if (tentativas.size() >= MAX_EMAILS_GUARDADOS) tentativas.values().removeIf(this::expirou);
        tentativas.compute(chave(email), (k, t) -> t == null || expirou(t)
                ? new Tentativas(1, relogio.instant())
                : new Tentativas(t.falhas() + 1, t.inicio()));
    }

    /** Senha certa: zera a contagem. */
    public void limpar(String email) { tentativas.remove(chave(email)); }

    private boolean expirou(Tentativas t) {
        return !relogio.instant().isBefore(t.inicio().plus(BLOQUEIO));
    }

    private static String chave(String email) {
        return email == null ? "" : email.trim().toLowerCase(Locale.ROOT);
    }
}
