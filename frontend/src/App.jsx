import { useState } from 'react';
import { BarraLateral } from './componentes/BarraLateral.jsx';
import { EjecucionProvider, useEjecucion } from './estado/ejecucionContexto.jsx';
import { VistaAuditoria } from './vistas/auditoria/VistaAuditoria.jsx';
import { VistaConfiguracion } from './vistas/configuracion/VistaConfiguracion.jsx';
import { VistaDashboard } from './vistas/dashboard/VistaDashboard.jsx';
import { VistaEjecucion } from './vistas/ejecucion/VistaEjecucion.jsx';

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
        {pestana === 'dashboard' && <VistaDashboard proyectoInicial={proyectoAuditoria} />}
        {pestana === 'configuracion' && <VistaConfiguracion auditoriaEnEjecucion={estado.fase === 'ejecutando'} />}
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
