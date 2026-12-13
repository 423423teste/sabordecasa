// Backend Node.js - Sabor de Casa
// Integração Central Pag (API Pix v1) com proteção da chave privada
const path = require('path');
const crypto = require('crypto');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const express = require('express');
const cors = require('cors');
const axios = require('axios');

// Gera a imagem do QR Code a partir do brcode (a Central Pag devolve só o texto copia e cola)
let QRCode = null;
try { QRCode = require('qrcode'); } catch (e) {
    console.warn('⚠️  Pacote "qrcode" não instalado (rode: npm install). O QR Code em imagem não será gerado; o copia e cola continua funcionando.');
}

const app = express();
app.use(cors());

// Configurações Central Pag
const CENTRALPAG_API_URL = (process.env.CENTRALPAG_API_URL || 'https://centralpague.com/api/v1').replace(/\/+$/, '');
const CENTRALPAG_API_KEY = process.env.CENTRALPAG_API_KEY || '';
const CENTRALPAG_WEBHOOK_SECRET = process.env.CENTRALPAG_WEBHOOK_SECRET || '';
const CENTRALPAG_EXPIRES_IN = Math.min(Math.max(parseInt(process.env.CENTRALPAG_EXPIRES_IN, 10) || 3600, 300), 2592000);
const PORT = process.env.PORT || 3000;

const cpHeaders = (extra = {}) => ({
    'Authorization': `Bearer ${CENTRALPAG_API_KEY}`,
    'Content-Type': 'application/json',
    ...extra
});

// ---------------------------------------------------------------------------
// Webhook (precisa do corpo BRUTO para validar a assinatura, por isso vem ANTES do express.json)
// ---------------------------------------------------------------------------
const eventosProcessados = new Set(); // evita processar o mesmo evento duas vezes (memória do processo)

function assinaturaValida(rawBody, header, secret) {
    const partes = {};
    String(header || '').split(',').forEach(p => {
        const i = p.indexOf('=');
        if (i > 0) partes[p.slice(0, i).trim()] = p.slice(i + 1).trim();
    });
    const t = parseInt(partes.t, 10);
    if (!t || !partes.v1 || Math.abs(Math.floor(Date.now() / 1000) - t) > 300) return false;
    const esperado = crypto.createHmac('sha256', secret).update(`${partes.t}.${rawBody}`).digest('hex');
    const a = Buffer.from(esperado, 'utf8');
    const b = Buffer.from(partes.v1, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}

app.post('/api/webhook/centralpag', express.raw({ type: '*/*', limit: '1mb' }), (req, res) => {
    if (!CENTRALPAG_WEBHOOK_SECRET) {
        return res.status(503).json({ success: false, error: 'Webhook não configurado' });
    }
    const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
    if (!assinaturaValida(raw, req.get('x-centralpag-signature'), CENTRALPAG_WEBHOOK_SECRET)) {
        return res.status(400).end();
    }
    let evento;
    try { evento = JSON.parse(raw); } catch (e) { return res.status(400).end(); }

    if (evento.id && eventosProcessados.has(evento.id)) return res.status(200).end();
    if (evento.id) {
        eventosProcessados.add(evento.id);
        if (eventosProcessados.size > 5000) eventosProcessados.delete(eventosProcessados.values().next().value);
    }

    if (evento.type === 'payment.paid') {
        const c = evento.data || {};
        console.log(`✅ Pix pago: cobrança ${c.id} (${c.txid}) valor ${(c.amount / 100).toFixed(2)}`);
        // Aqui entra a baixa/liberação do pedido (WhatsApp, planilha, banco etc.), se desejar.
    }
    res.status(200).end();
});

app.use(express.json());

// Bloquear arquivos internos (código do servidor, configuração e anotações) de acesso público
app.use((req, res, next) => {
    let p = '';
    try { p = decodeURIComponent(req.path).toLowerCase(); } catch (e) { return res.status(400).end(); }
    if (/^\/(server[^/]*\.js|package(-lock)?\.json|node_modules(\/|$)|\.)/.test(p) || /\.(md|toml|example)$/.test(p) || p.indexOf('/.') !== -1) {
        return res.status(404).end();
    }
    next();
});
app.use(express.static(__dirname, { dotfiles: 'deny' })); // Servir arquivos estáticos

// Catálogo oficial de produtos (fonte da verdade para preços)
// O backend NÃO confia nos preços enviados pelo frontend
const CATALOGO_PRODUTOS = {
    'churrascopequena': { nome: '2 Marmitex Pequena Com Churrasco', preco: 23.90 },
    'churrascogrande': { nome: '2 Marmitex Grande Com Churrasco', preco: 28.90 },
    'familia3churrasco': { nome: 'Kit Familia 3 Grande Com Churrasco', preco: 39.90 },
    'bifemilanesa': { nome: '2 Marmitex Grande Com Bife Milanesa Frango', preco: 28.90 },
    'strogonof': { nome: '2 Marmitex Grande Com Strogonof', preco: 28.90 },
    'costelaassada': { nome: '2 Marmitex Grande de Costela Assada', preco: 28.90 },
    'parmegiana': { nome: '2 Marmitex Grande Parmegiana', preco: 28.90 },
    'filepeixe': { nome: '2 Marmitex Grande de File de Peixe', preco: 28.90 },
    'feijoada': { nome: '2 Marmitex Grande de Feijoada', preco: 28.90 }
};

// Order bumps oficiais
const ORDER_BUMPS = {
    'coca2l': { nome: 'Coca Cola 2L', preco: 13.30 },
    'guarana2l': { nome: 'Guarana 2L', preco: 12.35 },
    'bolinhasqueijo': { nome: '25x Bolinhas de Queijo Quente', preco: 13.21 },
    'minicoxinhas': { nome: '25x Mini Coxinhas de Frango', preco: 18.90 },
    'acai300': { nome: '2 Copos Açaí 300ml', preco: 18.90 },
    'bolopote': { nome: 'Bolo de Pote Chocolate', preco: 9.50 },
    'pudim': { nome: 'Pudim', preco: 9.50 }
};

// Validar e calcular total no backend (NÃO confiar no frontend)
function calcularTotal(itens, orderBumps, frete) {
    let subtotal = 0;

    for (const item of itens) {
        const produto = CATALOGO_PRODUTOS[item.id];
        if (!produto) {
            throw new Error(`Produto inválido: ${item.id}`);
        }
        const quantidade = parseInt(item.quantidade) || 1;
        if (quantidade < 1 || quantidade > 100) {
            throw new Error(`Quantidade inválida para ${item.id}`);
        }
        subtotal += produto.preco * quantidade;
    }

    let totalOrderBumps = 0;
    for (const bump of orderBumps) {
        const bumpData = ORDER_BUMPS[bump.id];
        if (!bumpData) {
            throw new Error(`Order bump inválido: ${bump.id}`);
        }
        totalOrderBumps += bumpData.preco;
    }

    const freteValido = [0, 5].includes(parseFloat(frete)) ? parseFloat(frete) : 5;
    const total = subtotal + totalOrderBumps + freteValido;

    return {
        subtotal: Math.round(subtotal * 100), // Em centavos
        orderBumps: Math.round(totalOrderBumps * 100),
        frete: Math.round(freteValido * 100),
        total: Math.round(total * 100), // Em centavos (é o que a Central Pag espera em "amount")
        totalReais: parseFloat(total.toFixed(2))
    };
}

// Rota: Criar cobrança PIX (Central Pag)
app.post('/api/create-sale', async (req, res) => {
    try {
        const { cliente, itens, orderBumps, frete } = req.body;

        // Validações básicas
        if (!cliente || !cliente.nome || !cliente.telefone) {
            return res.status(400).json({ success: false, error: 'Dados do cliente incompletos' });
        }
        if (!Array.isArray(itens) || itens.length === 0) {
            return res.status(400).json({ success: false, error: 'Carrinho vazio' });
        }

        // Calcular total no backend (fonte da verdade)
        let valores;
        try {
            valores = calcularTotal(itens, Array.isArray(orderBumps) ? orderBumps : [], (frete === undefined || frete === null || frete === '') ? 5 : frete);
        } catch (e) {
            return res.status(400).json({ success: false, error: e.message });
        }

        const telefone = String(cliente.telefone || '').replace(/\D/g, '');
        const cpf = String(cliente.cpf || '').replace(/\D/g, '');
        const email = String(cliente.email || '').trim();
        if (telefone.length < 10) {
            return res.status(400).json({ success: false, error: 'Telefone inválido' });
        }
        if (cpf.length !== 11 && cpf.length !== 14) {
            return res.status(400).json({ success: false, error: 'Informe um CPF/CNPJ válido' });
        }
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
            return res.status(400).json({ success: false, error: 'Informe um e-mail válido' });
        }

        if (!CENTRALPAG_API_KEY) {
            console.error('CENTRALPAG_API_KEY não configurada');
            return res.status(500).json({ success: false, error: 'Erro de configuração do servidor' });
        }

        // Descrição do pedido (máx. 140 caracteres na Central Pag)
        const descricaoItens = itens.map(i => {
            const prod = CATALOGO_PRODUTOS[i.id];
            return prod ? `${parseInt(i.quantidade) || 1}x ${prod.nome}` : i.id;
        }).join(', ');
        const description = `Pedido Sabor de Casa: ${descricaoItens}`.slice(0, 140);

        // Idempotency-Key: mesmo carrinho + mesmo CPF em até 10 min => mesma cobrança (protege contra duplo clique/retry).
        // Se o carrinho mudar, a chave muda e uma nova cobrança é criada.
        const assinaturaPedido = crypto.createHash('sha256')
            .update(JSON.stringify({ cpf, itens: itens.map(i => [i.id, parseInt(i.quantidade) || 1]), bumps: (orderBumps || []).map(b => b.id), total: valores.total }))
            .digest('hex').slice(0, 32);
        const idempotencyKey = `pedido-${assinaturaPedido}-${Math.floor(Date.now() / 600000)}`;

        // Payload Central Pag (amount em CENTAVOS, expires_in em segundos)
        const payload = {
            amount: valores.total,
            description,
            expires_in: CENTRALPAG_EXPIRES_IN,
            payer: {
                name: String(cliente.nome).slice(0, 120),
                document: cpf
            }
        };

        const response = await axios.post(`${CENTRALPAG_API_URL}/charges`, payload, {
            headers: cpHeaders({ 'Idempotency-Key': idempotencyKey }),
            timeout: 30000
        });

        const charge = response.data || {};
        if (!charge.id || !charge.brcode) {
            console.error('Resposta inesperada da Central Pag:', JSON.stringify(charge));
            return res.status(500).json({ success: false, error: 'Erro ao criar cobrança PIX' });
        }

        // A API devolve só o texto copia e cola; geramos a imagem do QR Code aqui
        let qrCodeBase64 = null;
        if (QRCode) {
            try {
                qrCodeBase64 = await QRCode.toDataURL(charge.brcode, { margin: 1, width: 320, errorCorrectionLevel: 'M' });
            } catch (e) {
                console.error('Falha ao gerar imagem do QR Code:', e.message);
            }
        }

        res.json({
            success: true,
            transactionId: charge.id,
            qrCodeBase64,
            copyPaste: charge.brcode,
            valor: (charge.amount / 100).toFixed(2),
            expiresAt: charge.expires_at
        });

    } catch (error) {
        console.error('Erro ao criar venda:', error.message);

        let errorMsg = 'Erro ao processar pagamento';
        if (error.response) {
            const status = error.response.status;
            const err = (error.response.data && error.response.data.error) || {};
            console.error('Central Pag status:', status, 'code:', err.code, 'message:', err.message);
            // Só repassa a mensagem em erros de validação (ex.: valor mínimo); erros de chave/conta ficam só no log
            if (status === 400 && err.code === 'invalid' && err.message) errorMsg = err.message;
        }

        res.status(500).json({ success: false, error: errorMsg });
    }
});

// Rota: Verificar status do pagamento (Central Pag)
app.get('/api/check-status/:id', async (req, res) => {
    try {
        const { id } = req.params;

        // id (uuid) ou txid: só letras, números e hífen
        if (!id || !/^[A-Za-z0-9-]{8,64}$/.test(id)) {
            return res.status(400).json({ success: false, error: 'ID da cobrança inválido' });
        }
        if (!CENTRALPAG_API_KEY) {
            return res.status(500).json({ success: false, error: 'Erro de configuração do servidor' });
        }

        const response = await axios.get(`${CENTRALPAG_API_URL}/charges/${encodeURIComponent(id)}`, {
            headers: cpHeaders(),
            timeout: 15000
        });

        const charge = response.data || {};

        // Central Pag: pending | paid | expired | cancelled | refunded  ->  formato do frontend
        let status = 'PENDING';
        switch (String(charge.status || '').toLowerCase()) {
            case 'paid': status = 'PAID'; break;
            case 'expired':
            case 'cancelled': status = 'CANCELLED'; break;
            case 'refunded': status = 'REFUNDED'; break;
        }

        res.json({
            success: true,
            status,
            transactionId: charge.id || id,
            paidAt: charge.paid_at || null
        });

    } catch (error) {
        const code = error.response && error.response.status;
        console.error('Erro ao verificar status:', error.message);
        if (code === 404) {
            return res.status(404).json({ success: false, error: 'Cobrança não encontrada' });
        }
        res.status(500).json({ success: false, error: 'Erro ao verificar status do pagamento' });
    }
});

// Rota: Health check
app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        timestamp: new Date().toISOString(),
        centralpagConfigured: !!CENTRALPAG_API_KEY
    });
});

// Iniciar servidor
app.listen(PORT, () => {
    console.log(`🚀 Servidor Sabor de Casa rodando na porta ${PORT}`);
    console.log(`📦 Central Pag API: ${CENTRALPAG_API_KEY ? 'Configurada' : 'NÃO CONFIGURADA (defina CENTRALPAG_API_KEY no .env)'}`);
    console.log(`🔔 Webhook: ${CENTRALPAG_WEBHOOK_SECRET ? 'ativo em /api/webhook/centralpag' : 'desativado (sem CENTRALPAG_WEBHOOK_SECRET)'}`);
    console.log(`🌐 Acesse: http://localhost:${PORT}`);
});
