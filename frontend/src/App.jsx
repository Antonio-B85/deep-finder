import { useState } from 'react';
import { BarraLateral } from './componentes/BarraLateral.jsx';
import { EjecucionProvider, useEjecucion } from './estado/ejecucionContexto.jsx';
import { VistaAuditoria } from './vistas/auditoria/VistaAuditoria.jsx';
import { VistaEjecucion } from './vistas/ejecucion/VistaEjecucion.jsx';
import { VistaPendiente } from './vistas/pendiente/VistaPendiente.jsx';

function Contenido() {
  const [pestana, setPestana] = useState('ejecucion');
  const [proyectoAuditoria, setProyectoAuditoria] = useState(null);
  const { estado, ocultar, setOtraTareaActiva } = useEjecucion();

  function cambiarPestana(destino) {
    // Tras una auditoría exitosa, salir de Ejecución oculta el mini terminal hasta la próxima ejecución.
    if (destino !== 'ejecucion' && estado.fase === 'exitosa') ocultar();
    setPestana(destino);
  }

  function irAuditoria(proyecto) {
    if (proyecto) setProyectoAuditoria(proyecto);
    cambiarPestana('auditoria');
  }

  return (
    <div className="app">
      <BarraLateral activa={pestana} alCambiar={cambiarPestana} />
      <main className="contenido">
        {pestana === 'ejecucion' && <VistaEjecucion alIrAuditoria={irAuditoria} />}
        {pestana === 'auditoria' && (
          <VistaAuditoria
            proyectoInicial={proyectoAuditoria}
            otraTareaActiva={estado.fase === 'ejecutando'}
            alCambiarAnalisis={setOtraTareaActiva}
          />
        )}
        {pestana === 'dashboard' && (
          <VistaPendiente titulo="Dashboard" descripcion="Aquí verás la evolución histórica de errores por log y por período." />
        )}
        {pestana === 'configuracion' && (
          <VistaPendiente
            titulo="Configuración"
            descripcion="Aquí podrás ajustar los límites del motor, las extensiones válidas y los patrones de error."
          />
        )}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <EjecucionProvider>
      <Contenido />
    </EjecucionProvider>
  );
}
