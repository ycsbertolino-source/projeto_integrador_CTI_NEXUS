package com.cti.provedor.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.cti.provedor.config.ApiException;
import com.cti.provedor.dto.UploadDtos.EnvioValidadasRequest;
import com.cti.provedor.dto.UploadDtos.LinhaEnvio;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

/** Upload completo: o Java valida de novo e só manda ao Python as linhas válidas. */
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:upload;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "app.jwt.secret=segredo-de-teste-com-mais-de-32-caracteres-ok",
        "app.admin.senha="
})
class UploadServiceTest {

    @Autowired UploadService upload;
    @MockitoBean PythonEtlService python;  // o Python de mentira: não precisa estar ligado

    private static LinhaEnvio linha(int numero, String codigo, String segmento, String faturamento) {
        return new LinhaEnvio(numero, codigo, "Cliente " + codigo, "ana souza", segmento, "a", faturamento,
                "CRM, Suporte", "15/01/2025", "Campinas", "sp");
    }

    @Test
    @SuppressWarnings("unchecked")
    void mandaSoAsLinhasValidasAoPython() {
        when(python.enviar(anyString(), anyInt(), anyInt(), anyInt(), anyList()))
                .thenReturn(Map.of("ok", true, "loteId", 7, "estatisticas", Map.of()));

        Map<String, Object> resposta = upload.receberValidadas(new EnvioValidadasRequest("clientes.csv", 3, List.of(
                linha(2, "CTI001", "IND.", "R$ 1.850,00"),
                linha(3, "CTI002", "Agro", "100"),      // segmento desconhecido
                linha(4, "CTI001", "Comércio", "100")   // código repetido
        )));

        ArgumentCaptor<List<Map<String, Object>>> enviadas = ArgumentCaptor.forClass(List.class);
        verify(python).enviar(eq("clientes.csv"), eq(6), eq(5), eq(1), enviadas.capture());
        assertThat(enviadas.getValue()).hasSize(1);
        Map<String, Object> primeira = enviadas.getValue().get(0);
        assertThat(primeira).containsEntry("codigo_cliente", "CTI001")
                .containsEntry("nivel_cliente", "A")
                .containsEntry("servicos_contratados", "CRM;Suporte")
                .containsEntry("data_contratacao", "2025-01-15")
                .containsEntry("uf", "SP")
                .containsEntry("faturamento_anual", new BigDecimal("1850.00"));

        assertThat(resposta).containsEntry("loteId", 7).containsEntry("linhasValidas", 1)
                .containsEntry("linhasInvalidas", 5);
        assertThat((List<String>) resposta.get("rejeitadas")).hasSize(2)
                .anySatisfy(m -> assertThat(m).contains("Linha 3", "não reconhecido"))
                .anySatisfy(m -> assertThat(m).contains("Linha 4", "duplicado"));
    }

    @Test
    void semLinhaValidaNaoChamaOPython() {
        assertThatThrownBy(() -> upload.receberValidadas(new EnvioValidadasRequest("x.csv", 0,
                List.of(linha(2, "CTI001", "Agro", "100")))))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("Nenhuma linha válida");
        verify(python, never()).enviar(anyString(), anyInt(), anyInt(), anyInt(), anyList());
    }
}
