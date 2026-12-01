package com.cti.provedor.service;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.springframework.http.HttpStatus.BAD_GATEWAY;
import static org.springframework.http.HttpStatus.INTERNAL_SERVER_ERROR;
import static org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE;

import com.cti.provedor.config.ApiException;
import com.cti.provedor.config.AppProperties;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/** Faz POST /etl com as linhas válidas. O Java não grava nada do upload. */
@Component
public class PythonEtlService {

    private static final Logger log = LoggerFactory.getLogger(PythonEtlService.class);

    private final String url;
    private final String chave;
    private final HttpClient http;
    private final ObjectMapper json;

    public PythonEtlService(AppProperties props, ObjectMapper json) {
        this.url = props.etl().url();
        this.chave = props.etl().key() == null ? "" : props.etl().key().trim();
        this.http = HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)  // o uvicorn não aceita o upgrade para HTTP/2
                .connectTimeout(Duration.ofSeconds(10)).build();
        this.json = json;
    }

    public Map<String, Object> enviar(String arquivoNome, int recebidas, int invalidas, int comAviso,
                                      List<Map<String, Object>> linhas) {
        Map<String, Object> pedido = new LinkedHashMap<>();
        pedido.put("arquivoNome", arquivoNome);
        pedido.put("recebidas", recebidas);
        pedido.put("invalidas", invalidas);
        pedido.put("comAviso", comAviso);
        pedido.put("linhas", linhas);

        byte[] corpo;
        try {
            corpo = json.writeValueAsBytes(pedido);
        } catch (JsonProcessingException e) {
            throw new ApiException(INTERNAL_SERVER_ERROR, "Não foi possível montar o envio ao serviço Python.");
        }

        HttpRequest.Builder req = HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofMinutes(5))
                .header("Content-Type", "application/json; charset=utf-8")
                .POST(HttpRequest.BodyPublishers.ofByteArray(corpo));
        return chamar(req);
    }

    /** GET /dashboard no Python; vazio se ainda não houver lote. */
    public Optional<Map<String, Object>> buscarDashboard(Long loteId) {
        HttpResponse<String> resp = executar(get(loteId == null ? "/dashboard" : "/dashboard/" + loteId));
        if (resp.statusCode() == 404) return Optional.empty();
        return Optional.of(ler(resp, new TypeReference<Map<String, Object>>() {}));
    }

    /** GET /lotes no Python: o histórico de processamento. */
    public List<Map<String, Object>> buscarLotes() {
        return ler(executar(get("/lotes")), new TypeReference<List<Map<String, Object>>>() {});
    }

    private HttpRequest.Builder get(String caminho) {
        String base = url.replaceAll("/etl/?$", "");
        return HttpRequest.newBuilder(URI.create(base + caminho)).timeout(Duration.ofSeconds(30)).GET();
    }

    private Map<String, Object> chamar(HttpRequest.Builder req) {
        Map<String, Object> resultado = ler(executar(req), new TypeReference<Map<String, Object>>() {});
        if (!Boolean.TRUE.equals(resultado.get("ok"))
                || !(resultado.get("loteId") instanceof Number)
                || !(resultado.get("estatisticas") instanceof Map<?, ?>)) {
            log.warn("Python retornou dados incompletos para um upload.");
            throw new ApiException(BAD_GATEWAY, "O serviço Python retornou dados incompletos.");
        }
        return resultado;
    }

    private HttpResponse<String> executar(HttpRequest.Builder req) {
        if (!chave.isEmpty()) req.header("X-ETL-Key", chave);
        try {
            return http.send(req.build(), HttpResponse.BodyHandlers.ofString(UTF_8));
        } catch (IOException e) {  // Python desligado
            log.warn("Falha ao chamar o Python em {}: {}", url, e.getMessage());
            throw new ApiException(SERVICE_UNAVAILABLE, "Não foi possível falar com o serviço Python. Ele está ligado?");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ApiException(SERVICE_UNAVAILABLE, "O envio ao serviço Python foi interrompido.");
        }
    }

    private <T> T ler(HttpResponse<String> resp, TypeReference<T> tipo) {
        if (resp.statusCode() != 200) {
            log.warn("Python respondeu {}: {}", resp.statusCode(), resp.body());
            throw new ApiException(BAD_GATEWAY, "O serviço Python respondeu com erro (HTTP " + resp.statusCode() + ").");
        }
        try {
            return json.readValue(resp.body(), tipo);
        } catch (JsonProcessingException e) {
            log.warn("Python retornou uma resposta inválida: {}", e.getMessage());
            throw new ApiException(BAD_GATEWAY, "O serviço Python retornou uma resposta inválida.");
        }
    }
}
