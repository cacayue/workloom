import http from 'k6/http';
import { check, sleep } from 'k6';

// Base URL used to assemble the starter request list.
// {{BASE_URL}}

export const options = {
  stages: JSON.parse(String.raw`{{STAGES}}`),
  thresholds: JSON.parse(String.raw`{{THRESHOLDS}}`),
};

const endpoints = JSON.parse(String.raw`{{ENDPOINTS}}`);

function pickEndpoint() {
  const totalWeight = endpoints.reduce((sum, item) => sum + item.weight, 0);
  let cursor = Math.random() * totalWeight;

  for (const item of endpoints) {
    cursor -= item.weight;
    if (cursor <= 0) {
      return item;
    }
  }

  return endpoints[endpoints.length - 1];
}

export default function () {
  const request = pickEndpoint();
  const response = http.request(request.method, request.url, request.body, request.params);

  check(response, {
    'status is below 500': (r) => r.status < 500,
  });

  sleep(request.sleepSeconds);
}
