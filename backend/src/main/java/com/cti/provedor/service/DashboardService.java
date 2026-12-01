package com.cti.provedor.service;

import com.cti.provedor.config.AppProperties;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class DashboardService {

    private final JdbcTemplate jdbc;
    private final ObjectMapper json;

    private final PythonEtlService python;
    private final boolean lerDoPython;  // true no modo local (sem PostgreSQL)

    public DashboardService(JdbcTemplate jdbc, ObjectMapper json, PythonEtlService python, AppProperties props) {
        this.jdbc = jdbc;
        this.json = json;
        this.python = python;
        this.lerDoPython = props.dashboard() != null && "python".equalsIgnoreCase(props.dashboard().fonte());
    }

    public Map<String, Object> obterDashboard(Long loteId) {
        if (lerDoPython) return dashboardDoPython(loteId);
        List<Map<String, Object>> lotes = loteId == null
                ? jdbc.queryForList("""
                    SELECT id, arquivo_nome, status, linhas_recebidas, linhas_validas,
                           linhas_invalidas, linhas_com_aviso, criado_em
                    FROM upload_lote
                    WHERE status = 'PROCESSADO'
                    ORDER BY criado_em DESC
                    FETCH FIRST 1 ROWS ONLY
                    """)
                : jdbc.queryForList("""
                    SELECT id, arquivo_nome, status, linhas_recebidas, linhas_validas,
                           linhas_invalidas, linhas_com_aviso, criado_em
                    FROM upload_lote WHERE id = ?
                    """, loteId);
        if (lotes.isEmpty()) return Map.of();

        Map<String, Object> lote = lotes.getFirst();
        Long id = ((Number) lote.get("id")).longValue();
        List<String> dados = jdbc.queryForList(
                "SELECT dados_json FROM dashboard_lote WHERE upload_lote_id = ?",
                String.class,
                id
        );
        if (dados.isEmpty()) return Map.of();

        Map<String, Object> resultado = new LinkedHashMap<>(lote);
        resultado.put("loteId", id);
        try {
            resultado.put("estatisticas", json.readValue(dados.getFirst(), new TypeReference<>() {}));
        } catch (JsonProcessingException error) {
            throw new IllegalStateException("As estatísticas persistidas estão inválidas.", error);
        }
        return resultado;
    }

    private Map<String, Object> dashboardDoPython(Long loteId) {
        Map<String, Object> dados = python.buscarDashboard(loteId).orElse(Map.of());
        if (dados.get("estatisticas") == null) return Map.of();
        Map<String, Object> resultado = new LinkedHashMap<>(dados);
        resultado.put("loteId", dados.get("id"));
        return resultado;
    }

    /** Mesmos nomes de campo da consulta SQL de listarLotes. */
    private static Map<String, Object> loteDoPython(Map<String, Object> lote) {
        Map<String, Object> saida = new LinkedHashMap<>();
        saida.put("loteId", lote.get("id"));
        saida.put("arquivoNome", lote.get("arquivo_nome"));
        saida.put("status", lote.get("status"));
        saida.put("linhasRecebidas", lote.get("linhas_recebidas"));
        saida.put("linhasValidas", lote.get("linhas_validas"));
        saida.put("linhasInvalidas", lote.get("linhas_invalidas"));
        saida.put("linhasComAviso", lote.get("linhas_com_aviso"));
        saida.put("criadoEm", lote.get("criado_em"));
        saida.put("mensagemErro", lote.get("mensagem_erro"));
        return saida;
    }

    public List<Map<String, Object>> listarLotes() {
        if (lerDoPython) return python.buscarLotes().stream().map(DashboardService::loteDoPython).toList();
        return jdbc.queryForList("""
                SELECT id AS "loteId", arquivo_nome AS "arquivoNome", status,
                       linhas_recebidas AS "linhasRecebidas", linhas_validas AS "linhasValidas",
                       linhas_invalidas AS "linhasInvalidas", linhas_com_aviso AS "linhasComAviso",
                       criado_em AS "criadoEm", mensagem_erro AS "mensagemErro"
                FROM upload_lote
                ORDER BY criado_em DESC
                """);
    }
}
