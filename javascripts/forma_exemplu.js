import './sphere_texture_avion.js'

export class FormaExemplu extends HTMLElement {
  constructor() {
    super()
    this.attachShadow({ mode: 'open' })
    this.shadowRoot.innerHTML = `
      <style>
        .container {
          display: flex;
          justify-content: center;
          margin-top: 30vh;
          flex-direction: column;
          align-items: center;
          font-family: sans-serif;
          text-align: center;
        }
        .animatie {
          width: 300px;
        }
        .title{
          margin-top: 40px;
          font-size: 24px;
          font-weight: bold;
        }
        .text-body{
          margin-top: 12px;
          line-height: 1.4
        }
      </style>
      <div class="container">
        <sphere-avion-orbit class="animatie"></sphere-avion-orbit>
        <div class="title">Almost there!</div>
        <div class="text-body">
          We're confirming availability and pricing. <br>  Your offer
will be ready in a moment.
        </div>
      </div>
    `
  }

  async connectedCallback() {}
}

customElements.define('forma-exemplu', FormaExemplu)
