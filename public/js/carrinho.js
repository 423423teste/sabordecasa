// Sistema de Carrinho Unificado - Sabor de Casa (Versão Final Corrigida)
const CARRINHO_KEY = 'sabordecasa_carrinho_v3';

// Resolve caminho da imagem relativo à página atual (funciona em file:// e http://)
function resolverImagem(produtoId) {
    var path = window.location.pathname;
    var base = '';
    if (path.includes('/produtos/marmita/')) {
        base = '../../../';
    }
    var mapa = {
        'churrascopequena': 'produtos/marmita/churrascopequena/images/pequena.jpg',
        'churrascogrande': 'produtos/marmita/churrascogrande/images/grande2.jpg',
        'familia3churrasco': 'produtos/marmita/familia3churrasco/images/kitnovo.jpg',
        'bifemilanesa': 'produtos/marmita/Bife%20Milanesa/images/milanesa.jpg',
        'strogonof': 'produtos/marmita/strogonof/images/strog.jpg',
        'costelaassada': 'produtos/marmita/costelaassada/images/costela.jpg',
        'parmegiana': 'produtos/marmita/garndeparmegiana/images/parmegiana.jpg',
        'filepeixe': 'produtos/marmita/grandefilepeixe/images/filepeixe.jpg',
        'feijoada': 'produtos/marmita/feijoada/images/feijoada.jpg'
    };
    return base + (mapa[produtoId] || '');
}


// Migrar dados de chaves antigas do carrinho para a nova chave
(function migrarCarrinhoAntigo() {
    var chavesAntigas = ['sabordecasa_carrinho', 'sabordecasa_carrinho_v2'];
    var atual = localStorage.getItem(CARRINHO_KEY);
    if (!atual || atual === '[]') {
        for (var i = 0; i < chavesAntigas.length; i++) {
            var antigo = localStorage.getItem(chavesAntigas[i]);
            if (antigo && antigo !== '[]') {
                try {
                    var itens = JSON.parse(antigo);
                    if (Array.isArray(itens) && itens.length > 0) {
                        // Re-resolver imagens com caminhos relativos corretos
                        itens.forEach(function(item) {
                            if (item.id) {
                                item.imagem = resolverImagem(item.id);
                            }
                        });
                        localStorage.setItem(CARRINHO_KEY, JSON.stringify(itens));
                        console.log('Carrinho migrado da chave ' + chavesAntigas[i] + ' (' + itens.length + ' itens)');
                        break;
                    }
                } catch(e) {}
            }
        }
    }
})();

const CATALOGO_PRODUTOS = {
    'churrascopequena': { id: 'churrascopequena', nome: '2 Marmitex Pequena Com Churrasco', detalhe: '9 Complementos Grátis', preco: 23.90 },
    'churrascogrande': { id: 'churrascogrande', nome: '2 Marmitex Grande Com Churrasco', detalhe: '9 Complementos Grátis', preco: 28.90 },
    'familia3churrasco': { id: 'familia3churrasco', nome: 'Kit Familia 3 Grande Com Churrasco', detalhe: '9 Complementos Grátis', preco: 39.90 },
    'bifemilanesa': { id: 'bifemilanesa', nome: '2 Marmitex Grande Com Bife Milanesa Frango', detalhe: '9 Complementos Grátis', preco: 28.90 },
    'strogonof': { id: 'strogonof', nome: '2 Marmitex Grande Com Strogonof', detalhe: '9 Complementos Grátis', preco: 28.90 },
    'costelaassada': { id: 'costelaassada', nome: '2 Marmitex Grande de Costela Assada', detalhe: '9 Complementos Grátis', preco: 28.90 },
    'parmegiana': { id: 'parmegiana', nome: '2 Marmitex Grande Parmegiana', detalhe: '9 Complementos Grátis', preco: 28.90 },
    'filepeixe': { id: 'filepeixe', nome: '2 Marmitex Grande de File de Peixe', detalhe: '9 Complementos Grátis', preco: 28.90 },
    'feijoada': { id: 'feijoada', nome: '2 Marmitex Grande de Feijoada', detalhe: '9 Complementos Grátis', preco: 28.90 }
};

const FRETE_PADRAO = 5.00;

window.Carrinho = {
    getItems: function() {
        try {
            const raw = localStorage.getItem(CARRINHO_KEY);
            return raw ? JSON.parse(raw) : [];
        } catch (e) {
            console.error("Erro ao ler carrinho", e);
            return [];
        }
    },
    saveItems: function(items) {
        localStorage.setItem(CARRINHO_KEY, JSON.stringify(items));
        this.dispararEvento();
    },
    adicionar: function(produtoId, quantidade) {
        quantidade = parseInt(quantidade) || 1;
        const produto = CATALOGO_PRODUTOS[produtoId];
        if (!produto) {
            console.error('Produto não encontrado:', produtoId);
            return false;
        }
        const items = this.getItems();
        const existente = items.find(i => i.id === produtoId);
        if (existente) {
            existente.quantidade += quantidade;
        } else {
            items.push({
                id: produto.id,
                nome: produto.nome,
                detalhe: produto.detalhe,
                precoUnitario: produto.preco,
                quantidade: quantidade,
                imagem: resolverImagem(produtoId)
            });
        }
        this.saveItems(items);
        return true;
    },
    atualizarQuantidade: function(produtoId, quantidade) {
        const items = this.getItems();
        const item = items.find(i => i.id === produtoId);
        if (item) {
            if (quantidade <= 0) { this.remover(produtoId); }
            else { item.quantidade = quantidade; this.saveItems(items); }
        }
    },
    remover: function(produtoId) {
        const items = this.getItems().filter(i => i.id !== produtoId);
        this.saveItems(items);
    },
    limpar: function() {
        localStorage.removeItem(CARRINHO_KEY);
        this.dispararEvento();
    },
    getSubtotal: function() {
        return this.getItems().reduce((sum, i) => sum + (i.precoUnitario * i.quantidade), 0);
    },
    getTotalItens: function() {
        return this.getItems().reduce((sum, i) => sum + i.quantidade, 0);
    },
    dispararEvento: function() {
        window.dispatchEvent(new CustomEvent('carrinhoAtualizado'));
    }
};

window.abrirModalCarrinho = function() {
    let modal = document.getElementById('modalCarrinhoUnificado');
    if (!modal) {
        modal = criarHTMLModalCarrinho();
        document.body.appendChild(modal);
    }
    renderizarModalCarrinho();
    modal.classList.add('aberto');
    document.body.classList.add('carrinho-unificado-aberto');
    ['modal', 'modalCarregando', 'meuCarrinho', 'opacidade', 'modalImagem'].forEach(function(id) {
        var el = document.getElementById(id);
        if (el) {
            el.style.setProperty('display', 'none', 'important');
            el.style.setProperty('visibility', 'hidden', 'important');
            el.style.setProperty('opacity', '0', 'important');
            el.style.setProperty('pointer-events', 'none', 'important');
        }
    });
    document.querySelectorAll('.opacidade').forEach(function(el) {
        el.classList.remove('opacidade');
        el.style.setProperty('display', 'none', 'important');
    });
    var mc = document.getElementById('meuCarrinho');
    if (mc) mc.classList.remove('mostrar');
};

window.fecharModalCarrinho = function() {
    const modal = document.getElementById('modalCarrinhoUnificado');
    if (modal) {
        modal.classList.remove('aberto');
        document.body.classList.remove('carrinho-unificado-aberto');
        document.body.style.overflow = '';
        ['modal', 'modalCarregando', 'meuCarrinho', 'opacidade', 'modalImagem'].forEach(function(id) {
            var el = document.getElementById(id);
            if (el) {
                el.style.removeProperty('display');
                el.style.removeProperty('visibility');
                el.style.removeProperty('opacity');
                el.style.removeProperty('pointer-events');
            }
        });
    }
};

function criarHTMLModalCarrinho() {
    const div = document.createElement('div');
    div.id = 'modalCarrinhoUnificado';
    div.className = 'modal-carrinho-unificado';
    div.innerHTML = `
    <div class="mcu-overlay" onclick="fecharModalCarrinho()"></div>
    <div class="mcu-painel">
        <div class="mcu-header">
            <h2><i class="fa-solid fa-bag-shopping"></i> Seu Carrinho</h2>
            <button class="mcu-fechar" onclick="fecharModalCarrinho()" aria-label="Fechar"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <div class="mcu-corpo">
            <div class="mcu-itens"></div>
            <div class="mcu-vazio" style="display:none;">
                <i class="fa-solid fa-cart-shopping"></i>
                <p>Seu carrinho está vazio</p>
                <small>Adicione marmitas deliciosas!</small>
            </div>
        </div>
        <div class="mcu-rodape" style="display:none;">
            <div class="mcu-resumo">
                <div class="mcu-linha"><span>Subtotal</span><span class="mcu-subtotal">R$ 0,00</span></div>
                <div class="mcu-linha mcu-frete-info"><span>Frete</span><span>R$ 5,00</span></div>
                <div class="mcu-linha mcu-total"><span>Total</span><span class="mcu-valor-total">R$ 0,00</span></div>
            </div>
            <div class="mcu-acoes">
                <button class="mcu-btn-continuar" onclick="fecharModalCarrinho()"><i class="fa-solid fa-arrow-left"></i> Continuar Comprando</button>
                <button class="mcu-btn-finalizar" onclick="irParaCheckout()">Finalizar Pedido <i class="fa-solid fa-arrow-right"></i></button>
            </div>
        </div>
    </div>`;
    return div;
}

window.renderizarModalCarrinho = function() {
    const modal = document.getElementById('modalCarrinhoUnificado');
    if (!modal) return;
    const itens = Carrinho.getItems();
    const containerItens = modal.querySelector('.mcu-itens');
    const vazio = modal.querySelector('.mcu-vazio');
    const rodape = modal.querySelector('.mcu-rodape');
    if (itens.length === 0) {
        containerItens.innerHTML = '';
        vazio.style.display = 'flex';
        rodape.style.display = 'none';
        return;
    }
    vazio.style.display = 'none';
    rodape.style.display = 'block';
    containerItens.innerHTML = itens.map(item => `
    <div class="mcu-item" data-id="${item.id}">
        <div class="mcu-item-img">
            <img src="${item.imagem}" alt="${item.nome}" onerror="this.style.background='#eee'">
        </div>
        <div class="mcu-item-info">
            <h4>${item.nome}</h4>
            <small>${item.detalhe || ''}</small>
            <div class="mcu-item-preco">R$ ${item.precoUnitario.toFixed(2).replace('.', ',')}</div>
        </div>
        <div class="mcu-item-qtde">
            <button onclick="Carrinho.atualizarQuantidade('${item.id}', ${item.quantidade - 1}); renderizarModalCarrinho();" aria-label="Diminuir"><i class="fa-solid fa-minus"></i></button>
            <span>${item.quantidade}</span>
            <button onclick="Carrinho.atualizarQuantidade('${item.id}', ${item.quantidade + 1}); renderizarModalCarrinho();" aria-label="Aumentar"><i class="fa-solid fa-plus"></i></button>
        </div>
        <div class="mcu-item-subtotal">R$ ${(item.precoUnitario * item.quantidade).toFixed(2).replace('.', ',')}</div>
        <button class="mcu-item-remover" onclick="Carrinho.remover('${item.id}'); renderizarModalCarrinho();" aria-label="Remover"><i class="fa-solid fa-trash"></i></button>
    </div>`).join('');
    const subtotal = Carrinho.getSubtotal();
    const total = subtotal + FRETE_PADRAO;
    modal.querySelector('.mcu-subtotal').textContent = 'R$ ' + subtotal.toFixed(2).replace('.', ',');
    modal.querySelector('.mcu-valor-total').textContent = 'R$ ' + total.toFixed(2).replace('.', ',');
};

// ===== Pop-up "Deseja que entregamos agora?" =====
const AGENDAMENTO_KEY = 'sabordecasa_agendamento';

function baseCaminhoSite() {
    return window.location.pathname.includes('/produtos/marmita/') ? '../../../' : '';
}

function fecharPopupEntrega() {
    var el = document.getElementById('popupEntrega');
    if (el) el.remove();
    document.body.classList.remove('popup-entrega-aberto');
}

function seguirParaCheckout() {
    window.location.href = baseCaminhoSite() + 'checkout.html';
}

function popupEntregaPasso1() {
    var box = document.querySelector('#popupEntrega .pe-box');
    box.innerHTML =
        '<div class="pe-icone"><span>?</span></div>' +
        '<h2 class="pe-titulo">Deseja que entregamos agora?</h2>' +
        '<div class="pe-botoes">' +
        '<button type="button" class="pe-btn pe-sim" id="peSim">Sim, por favor!</button>' +
        '<button type="button" class="pe-btn pe-nao" id="peNao">Não, quero agendar a entrega!</button>' +
        '</div>';
    document.getElementById('peSim').onclick = function() {
        localStorage.removeItem(AGENDAMENTO_KEY);
        fecharPopupEntrega();
        seguirParaCheckout();
    };
    document.getElementById('peNao').onclick = popupEntregaPasso2;
    document.getElementById('peSim').focus();
}

function popupEntregaPasso2() {
    var hoje = new Date();
    var yyyy = hoje.getFullYear(), mm = ('0' + (hoje.getMonth() + 1)).slice(-2), dd = ('0' + hoje.getDate()).slice(-2);
    var hojeStr = yyyy + '-' + mm + '-' + dd;
    var box = document.querySelector('#popupEntrega .pe-box');
    box.innerHTML =
        '<div class="pe-icone"><span>?</span></div>' +
        '<h2 class="pe-titulo">Quando você quer receber?</h2>' +
        '<div class="pe-campos">' +
        '<label>Dia da entrega<input type="date" id="peData" min="' + hojeStr + '" value="' + hojeStr + '"></label>' +
        '<label>Horário<select id="peHora"></select></label>' +
        '<p class="pe-erro" id="peErro"></p>' +
        '</div>' +
        '<div class="pe-botoes">' +
        '<button type="button" class="pe-btn pe-sim" id="peConfirmar">Confirmar agendamento</button>' +
        '<button type="button" class="pe-btn pe-voltar" id="peVoltar">Voltar</button>' +
        '</div>';
    function montarHorarios() {
        var sel = document.getElementById('peHora');
        var ehHoje = document.getElementById('peData').value === hojeStr;
        var agora = new Date();
        var minutosAgora = agora.getHours() * 60 + agora.getMinutes() + 40; // antecedência mínima de 40 min
        var html = '';
        for (var m = 10 * 60; m <= 22 * 60; m += 30) {
            if (ehHoje && m < minutosAgora) continue;
            var h = ('0' + Math.floor(m / 60)).slice(-2), mi = ('0' + (m % 60)).slice(-2);
            html += '<option value="' + h + ':' + mi + '">' + h + ':' + mi + '</option>';
        }
        sel.innerHTML = html || '<option value="">Sem horários hoje</option>';
    }
    montarHorarios();
    document.getElementById('peData').onchange = montarHorarios;
    document.getElementById('peVoltar').onclick = popupEntregaPasso1;
    document.getElementById('peConfirmar').onclick = function() {
        var data = document.getElementById('peData').value;
        var hora = document.getElementById('peHora').value;
        var erro = document.getElementById('peErro');
        if (!data || !hora) { erro.textContent = 'Escolha o dia e o horário da entrega.'; return; }
        localStorage.setItem(AGENDAMENTO_KEY, JSON.stringify({ data: data, hora: hora }));
        fecharPopupEntrega();
        seguirParaCheckout();
    };
}

window.irParaCheckout = function() {
    if (Carrinho.getItems().length === 0) { alert('Seu carrinho está vazio!'); return; }
    if (document.getElementById('popupEntrega')) return;
    var wrap = document.createElement('div');
    wrap.id = 'popupEntrega';
    wrap.className = 'popup-entrega';
    wrap.innerHTML = '<div class="pe-box" role="dialog" aria-modal="true"></div>';
    document.body.appendChild(wrap);
    document.body.classList.add('popup-entrega-aberto');
    popupEntregaPasso1();
};

function atualizarContadorCarrinho() {
    const total = Carrinho.getTotalItens();
    document.querySelectorAll('[data-contador-carrinho]').forEach(el => {
        el.textContent = total;
        el.style.display = total > 0 ? 'inline-flex' : 'none';
    });
}
document.addEventListener('DOMContentLoaded', atualizarContadorCarrinho);
window.addEventListener('carrinhoAtualizado', atualizarContadorCarrinho);

(function() {
    if (typeof jQuery !== 'undefined') {
        var originalAddClass = jQuery.fn.addClass;
        jQuery.fn.addClass = function(className) {
            if (className === 'opacidade' && document.body.classList.contains('carrinho-unificado-aberto')) { return this; }
            return originalAddClass.apply(this, arguments);
        };
    }
})();
