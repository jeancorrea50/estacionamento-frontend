import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { SKIP_MUTATION_THROTTLE_HEADER } from '../../../core/api/interceptors/mutation-throttle.interceptor';
import { throwIfServiceFailure, unwrapServiceResult } from '../../../core/api/utils/service-result.util';
import type {
  LeituraPlacaFiltro,
  LeituraPlacaInput,
  LeituraPlacaPagina,
  OcorrenciaAparelhoInput,
  VisionAgente,
  VisionCamera,
  VisionCameraInput,
} from '../models/vision.models';

/** A fila repete o mesmo envio de propósito, e o servidor não duplica. */
const REPETIR = { headers: { [SKIP_MUTATION_THROTTLE_HEADER]: '1' } };

const API = `${environment.API_BASE_URL}/vision`;

/** Câmeras e leituras de placa do pátio da sessão. */
@Injectable({ providedIn: 'root' })
export class VisionService {
  private readonly http = inject(HttpClient);

  listarAgentes(): Observable<VisionAgente[]> {
    return this.http.get<unknown>(`${API}/agentes`).pipe(map((b) => unwrapServiceResult<VisionAgente[]>(b) ?? []));
  }

  criarAgente(descricao: string): Observable<VisionAgente> {
    return this.http.post<unknown>(`${API}/agentes`, { descricao }).pipe(map((b) => unwrapServiceResult<VisionAgente>(b)));
  }

  gerarNovaChave(id: number): Observable<VisionAgente> {
    return this.http.post<unknown>(`${API}/agentes/${id}/nova-chave`, {}).pipe(map((b) => unwrapServiceResult<VisionAgente>(b)));
  }

  removerAgente(id: number): Observable<void> {
    return this.http.delete<unknown>(`${API}/agentes/${id}`).pipe(map((b) => throwIfServiceFailure(b)));
  }

  listarCameras(): Observable<VisionCamera[]> {
    return this.http.get<unknown>(`${API}/cameras`).pipe(map((b) => unwrapServiceResult<VisionCamera[]>(b) ?? []));
  }

  /** Devolve a câmera gravada: o servidor numera o nome quando ele já existe no pátio. */
  salvarCamera(id: number | null, input: VisionCameraInput): Observable<VisionCamera> {
    const req = id
      ? this.http.put<unknown>(`${API}/cameras/${id}`, input)
      : this.http.post<unknown>(`${API}/cameras`, input);
    return req.pipe(map((b) => unwrapServiceResult<VisionCamera>(b)));
  }

  alternarOcr(id: number, ativo: boolean): Observable<void> {
    return this.http.patch<unknown>(`${API}/cameras/${id}/ocr`, { ativo }).pipe(map((b) => throwIfServiceFailure(b)));
  }

  removerCamera(id: number): Observable<void> {
    return this.http.delete<unknown>(`${API}/cameras/${id}`).pipe(map((b) => throwIfServiceFailure(b)));
  }

  // Câmera deste navegador. Falhas aqui não geram toast (ver error.interceptor): o leitor tenta de novo sozinho.

  registrarStatus(cameraId: number, conectada: boolean, erro: string | null): Observable<void> {
    return this.http
      .post<unknown>(`${API}/cameras/${cameraId}/status`, { conectada, erro })
      .pipe(map((b) => throwIfServiceFailure(b)));
  }

  registrarLeitura(cameraId: number, input: LeituraPlacaInput): Observable<{ uploadUrl: string | null }> {
    return this.http
      .post<unknown>(`${API}/cameras/${cameraId}/leituras`, input, REPETIR)
      .pipe(map((b) => unwrapServiceResult<{ uploadUrl: string | null }>(b)));
  }

  confirmarFoto(cameraId: number, eventoId: string): Observable<void> {
    return this.http
      .post<unknown>(`${API}/cameras/${cameraId}/leituras/${eventoId}/foto-enviada`, {}, REPETIR)
      .pipe(map((b) => throwIfServiceFailure(b)));
  }

  registrarOcorrencia(input: OcorrenciaAparelhoInput): Observable<void> {
    return this.http
      .post<unknown>(`${API}/aparelho/ocorrencias`, input, REPETIR)
      .pipe(map((b) => throwIfServiceFailure(b)));
  }

  listarLeituras(filtro: LeituraPlacaFiltro): Observable<LeituraPlacaPagina> {
    let params = new HttpParams();
    for (const [chave, valor] of Object.entries(filtro)) {
      if (valor != null && valor !== '') params = params.set(chave, String(valor));
    }
    return this.http.get<unknown>(`${API}/leituras`, { params }).pipe(map((b) => unwrapServiceResult<LeituraPlacaPagina>(b)));
  }

  /** O veículo não vai entrar: sai da fila de todos os aparelhos. O agendamento continua valendo. */
  recusarEntrada(leituraId: number): Observable<void> {
    return this.http.post<unknown>(`${API}/leituras/${leituraId}/recusar`, {}).pipe(map((b) => throwIfServiceFailure(b)));
  }

  /** URL temporária da foto no armazenamento. */
  obterFoto(leituraId: number): Observable<string> {
    return this.http.get<unknown>(`${API}/leituras/${leituraId}/foto`).pipe(map((b) => unwrapServiceResult<{ url: string }>(b).url));
  }
}
