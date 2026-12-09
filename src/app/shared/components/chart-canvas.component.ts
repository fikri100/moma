import {
  AfterViewInit,
  Component,
  ElementRef,
  Input,
  OnChanges,
  OnDestroy,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import { Chart, ChartConfiguration, ChartType, registerables } from 'chart.js';

Chart.register(...registerables);

@Component({
  selector: 'app-chart-canvas',
  standalone: false,
  template: `
    <div class="chart-box" [style.height.px]="height">
      <canvas #canvasEl></canvas>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
        max-width: 100%;
        min-width: 0;
      }
      .chart-box {
        position: relative;
        width: 100%;
        max-width: 100%;
        min-width: 0;
        overflow: hidden;
      }
      canvas {
        max-width: 100% !important;
      }
    `,
  ],
})
export class ChartCanvasComponent implements AfterViewInit, OnChanges, OnDestroy {
  @ViewChild('canvasEl') canvasRef?: ElementRef<HTMLCanvasElement>;
  @Input({ required: true }) type: ChartType = 'bar';
  @Input({ required: true }) data!: ChartConfiguration['data'];
  @Input() options?: ChartConfiguration['options'];
  @Input() height = 280;

  private chart: Chart | null = null;

  ngAfterViewInit(): void {
    this.renderChart();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.canvasRef) return;
    if (changes['type']) {
      this.renderChart();
      return;
    }
    if (this.chart && (changes['data'] || changes['options'])) {
      this.chart.data = this.data;
      if (this.options) {
        this.chart.options = {
          responsive: true,
          maintainAspectRatio: false,
          ...this.options,
        };
      }
      this.chart.update();
    } else if (!this.chart) {
      this.renderChart();
    }
  }

  ngOnDestroy(): void {
    this.chart?.destroy();
    this.chart = null;
  }

  private renderChart(): void {
    const canvas = this.canvasRef?.nativeElement;
    if (!canvas || !this.data) return;
    this.chart?.destroy();
    this.chart = new Chart(canvas, {
      type: this.type,
      data: this.data,
      options: {
        responsive: true,
        maintainAspectRatio: false,
        ...this.options,
      },
    });
  }
}
