
require("dotenv").config();

const express = require("express");
const path = require("path");
const crypto = require("node:crypto");
const rateLimit = require("express-rate-limit");

const app = express();
app.set("trust proxy", 1);

const PORT = Number(process.env.PORT_SERVER || process.env.PORT) || 3000;
const HOST = process.env.HOST || (process.env.PORT_SERVER ? "0.0.0.0" : "127.0.0.1");
const ONE360_BASE_URL = process.env.ONE360_BASE_URL;
const ONE360_API_KEY = process.env.ONE360_API_KEY;
const TURNSTILE_SECRET_KEY = process.env.TURNSTILE_SECRET_KEY;
const QUEUE_ID = Number(process.env.ONE360_QUEUE_ID);
const PIPELINE_ID = Number(process.env.ONE360_PIPELINE_ID);
const STAGE_ID = Number(process.env.ONE360_STAGE_ID);
const RESPONSIBLE_ID = Number(process.env.ONE360_RESPONSIBLE_ID);
const PUBLIC_DIR = process.env.PUBLIC_DIR || __dirname;

app.disable("x-powered-by");
app.use(express.json({ limit: "16kb" }));
app.use("/css", express.static(path.join(PUBLIC_DIR, "css")));
app.use("/js", express.static(path.join(PUBLIC_DIR, "js")));
app.use("/img", express.static(path.join(PUBLIC_DIR, "img")));

app.get("/", (req, res) => res.sendFile(path.join(PUBLIC_DIR, "index.html")));
app.get("/api/health", (req, res) => {
    res.json({
        status: "online",
        projeto: "SMS Homologado",
        mensagem: "Servidor funcionando!"
    });
});

function normalizarTelefone(valor) {
    let telefone = String(valor ?? "").replace(/\D/g, "");
    if (telefone.startsWith("55") && [12, 13].includes(telefone.length)) {
        telefone = telefone.slice(2);
    }
    return /^[1-9]{2}\d{8,9}$/.test(telefone) ? `+55${telefone}` : null;
}

function configuracaoValida() {
    return Boolean(
        ONE360_BASE_URL &&
        ONE360_API_KEY &&
        [QUEUE_ID, PIPELINE_ID, STAGE_ID, RESPONSIBLE_ID]
            .every(id => Number.isInteger(id) && id > 0)
    );
}

const limitadorLeads = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
        success: false,
        message: "Muitas solicitações realizadas. Aguarde 15 minutos antes de tentar novamente."
    }
});

const registrosDeEnvio = new Map();
const TEMPO_DUPLICIDADE_MS = 15 * 60 * 1000;
const TEMPO_INCERTEZA_MS = 3 * 60 * 1000;

function gerarChaveDoEnvio(nome, telefone, email, credito) {
    const dados = [
        nome.replace(/\s+/g, " ").toLowerCase(),
        telefone,
        email.toLowerCase(),
        credito.replace(/\s+/g, " ").toLowerCase()
    ];
    return crypto.createHmac("sha256", ONE360_API_KEY)
        .update(JSON.stringify(dados))
        .digest("hex");
}

function limparRegistrosExpirados() {
    const agora = Date.now();
    for (const [chave, registro] of registrosDeEnvio) {
        if (registro.estado !== "pendente" && registro.expiraEm <= agora) {
            registrosDeEnvio.delete(chave);
        }
    }
}

function responderCriacao(res, resultado, repetido) {
    if (!resultado.sucesso) {
        return res.status(502).json({
            success: false,
            message: "Não foi possível confirmar o cadastro. Confira a One360 antes de tentar novamente."
        });
    }
    return res.status(repetido ? 200 : 201).json({
        success: true,
        message: repetido
            ? "Solicitação já registrada anteriormente."
            : "Oportunidade criada com sucesso!",
        opportunityId: resultado.id
    });
}

async function enviarOportunidade(oportunidade) {
    try {
        const url = new URL("/int/createOpportunity", ONE360_BASE_URL);
        if (url.protocol !== "https:") throw new Error("URL da API sem HTTPS.");

        const resposta = await fetch(url, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Accept": "application/json"
            },
            body: JSON.stringify(oportunidade),
            signal: AbortSignal.timeout(15000)
        });
        const resultado = await resposta.json().catch(() => null);

        if (!resposta.ok) {
            console.error("Erro da One360. HTTP:", resposta.status,
                "Código:", resultado?.errorCode || "Não informado");
            return { sucesso: false };
        }
        if (!Number.isInteger(resultado?.id) || resultado.id <= 0) {
            console.error("Resposta inesperada da One360.");
            return { sucesso: false };
        }

        console.log("Oportunidade criada. ID:", resultado.id);
        return { sucesso: true, id: resultado.id };
    } catch (erro) {
        console.error("Falha na integração One360:", erro.name);
        return { sucesso: false };
    }
}

async function verificarTurnstile(token) {
    const dados = new URLSearchParams({
        secret: TURNSTILE_SECRET_KEY,
        response: token
    });
    const resposta = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: dados.toString(),
        signal: AbortSignal.timeout(10000)
    });
    if (!resposta.ok) {
        throw new Error(`Falha na verificação Cloudflare: HTTP ${resposta.status}`);
    }
    const resultado = await resposta.json();
    return resultado.success === true;
}

app.post("/api/leads", limitadorLeads, async (req, res) => {
    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return res.status(400).json({ success: false, message: "Dados inválidos." });
    }

    const { name, phone, email, credit, turnstileToken } = body;
    const nome = typeof name === "string" ? name.trim() : "";
    const emailCliente = typeof email === "string" ? email.trim() : "";
    const credito = typeof credit === "string" ? credit.trim() : "";
    const telefone = normalizarTelefone(phone);

    if (
        nome.length < 2 || nome.length > 100 || !telefone ||
        emailCliente.length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailCliente) ||
        credito.length > 50
    ) {
        return res.status(400).json({
            success: false,
            message: "Confira os dados do formulário."
        });
    }

    if (!configuracaoValida()) {
        console.error("Configuração da One360 incompleta.");
        return res.status(503).json({ success: false, message: "Integração indisponível." });
    }

    if (!TURNSTILE_SECRET_KEY) {
        console.error("Chave Turnstile não configurada.");
        return res.status(503).json({
            success: false,
            message: "Verificação de segurança indisponível."
        });
    }

    if (typeof turnstileToken !== "string" || !turnstileToken.trim() || turnstileToken.length > 2048) {
        return res.status(400).json({
            success: false,
            message: "Verificação de segurança obrigatória."
        });
    }

    try {
        if (!await verificarTurnstile(turnstileToken.trim())) {
            return res.status(403).json({
                success: false,
                message: "Não foi possível validar a verificação de segurança. Atualize a verificação e tente novamente."
            });
        }
    } catch (erro) {
        console.error("Falha na validação Turnstile:", erro.name);
        return res.status(503).json({
            success: false,
            message: "Verificação de segurança temporariamente indisponível."
        });
    }

    limparRegistrosExpirados();
    const chave = gerarChaveDoEnvio(nome, telefone, emailCliente, credito);
    const registroAnterior = registrosDeEnvio.get(chave);

    if (registroAnterior) {
        if (registroAnterior.estado === "concluido") {
            return responderCriacao(res, {
                sucesso: true,
                id: registroAnterior.id
            }, true);
        }
        if (registroAnterior.estado === "incerto") {
            return res.status(409).json({
                success: false,
                message: "Um envio recente não pôde ser confirmado. Confira a One360 antes de tentar novamente."
            });
        }
        if (registroAnterior.estado === "pendente") {
            const resultado = await registroAnterior.promessa;
            return responderCriacao(res, resultado, true);
        }
    }

    const oportunidade = {
        queueId: QUEUE_ID,
        apiKey: ONE360_API_KEY,
        fkPipeline: PIPELINE_ID,
        fkStage: STAGE_ID,
        responsableid: RESPONSIBLE_ID,
        title: `Lead - ${nome}`,
        mainphone: telefone,
        mainmail: emailCliente,
        description: [
            "Origem: Landing Page SMS Homologado",
            `Nome: ${nome}`,
            `Interesse em créditos: ${credito || "Não informado"}`
        ].join("\n")
    };

    const promessa = enviarOportunidade(oportunidade);
    registrosDeEnvio.set(chave, { estado: "pendente", promessa });
    const resultado = await promessa;

    registrosDeEnvio.set(chave, resultado.sucesso
        ? { estado: "concluido", id: resultado.id, expiraEm: Date.now() + TEMPO_DUPLICIDADE_MS }
        : { estado: "incerto", expiraEm: Date.now() + TEMPO_INCERTEZA_MS }
    );

    return responderCriacao(res, resultado, false);
});

app.listen(PORT, HOST, () => {
    console.log("==============================");
    console.log(" SMS HOMOLOGADO - API");
    console.log("==============================");
    console.log(`Host: ${HOST}`);
    console.log(`Porta: ${PORT}`);
    console.log("Status: Online");
});
