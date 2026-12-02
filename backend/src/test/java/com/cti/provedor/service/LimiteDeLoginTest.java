package com.cti.provedor.service;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.cti.provedor.config.ApiException;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;

/** 5 senhas erradas bloqueiam o e-mail por 15 minutos; depois disso libera de novo. */
class LimiteDeLoginTest {

    /** Relógio que o teste consegue adiantar. */
    static class RelogioFalso extends Clock {
        Instant agora = Instant.parse("2026-01-01T10:00:00Z");
        @Override public ZoneOffset getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(java.time.ZoneId zone) { return this; }
        @Override public Instant instant() { return agora; }
    }

    @Test
    void bloqueiaDepoisDeCincoFalhasELiberaDepoisDoTempo() {
        RelogioFalso relogio = new RelogioFalso();
        LimiteDeLogin limite = new LimiteDeLogin(relogio);

        for (int i = 0; i < LimiteDeLogin.MAX_FALHAS; i++) {
            assertThatCode(() -> limite.verificar("Ana@Teste.com")).doesNotThrowAnyException();
            limite.registrarFalha("ana@teste.com");
        }
        assertThatThrownBy(() -> limite.verificar("ANA@teste.com"))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("15 minuto");
        assertThatCode(() -> limite.verificar("outra@teste.com")).doesNotThrowAnyException();

        relogio.agora = relogio.agora.plus(LimiteDeLogin.BLOQUEIO);
        assertThatCode(() -> limite.verificar("ana@teste.com")).doesNotThrowAnyException();
    }

    @Test
    void senhaCertaZeraAContagem() {
        LimiteDeLogin limite = new LimiteDeLogin(new RelogioFalso());
        for (int i = 0; i < LimiteDeLogin.MAX_FALHAS - 1; i++) limite.registrarFalha("bia@teste.com");
        limite.limpar("bia@teste.com");
        limite.registrarFalha("bia@teste.com");
        assertThatCode(() -> limite.verificar("bia@teste.com")).doesNotThrowAnyException();
    }
}
